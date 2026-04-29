import json
import boto3
import uuid
import os
import hashlib
import logging
import urllib.request
import re
from datetime import datetime, timezone
from decimal import Decimal

import jwt
from jwt import PyJWKClient

logger = logging.getLogger()
logger.setLevel(logging.INFO)

s3_client = boto3.client('s3', region_name='us-east-1')
transcribe = boto3.client('transcribe', region_name='us-east-1')
bedrock = boto3.client('bedrock-runtime', region_name='us-east-1')
dynamodb = boto3.resource('dynamodb')

AUDIO_BUCKET = os.environ.get('AUDIO_BUCKET', 'nurse-chart-audio-658150330788')
NOTES_TABLE = os.environ.get('NOTES_TABLE', 'nurse-chart-notes-dev')
USER_POOL_ID = os.environ.get('USER_POOL_ID', 'us-east-1_1YmX0W5wu')
COGNITO_REGION = os.environ.get('COGNITO_REGION', 'us-east-1')
COGNITO_APP_CLIENT_ID = os.environ.get('COGNITO_APP_CLIENT_ID', '')
ALLOWED_ORIGINS = [
    o.strip()
    for o in os.environ.get('ALLOWED_ORIGINS', '').split(',')
    if o.strip()
]
MAX_TRANSCRIPT_CHARS = int(os.environ.get('MAX_TRANSCRIPT_CHARS', '20000'))

COGNITO_ISSUER = f'https://cognito-idp.{COGNITO_REGION}.amazonaws.com/{USER_POOL_ID}'
JWKS_URL = f'{COGNITO_ISSUER}/.well-known/jwks.json'
_jwk_client = PyJWKClient(JWKS_URL, cache_keys=True, lifespan=3600)


class DecimalEncoder(json.JSONEncoder):
    def default(self, obj):
        if isinstance(obj, Decimal):
            return int(obj) if obj % 1 == 0 else float(obj)
        return super().default(obj)


def cors_headers(event):
    origin = (event.get('headers') or {}).get('Origin') or (event.get('headers') or {}).get('origin') or ''
    allow_origin = origin if (origin and origin in ALLOWED_ORIGINS) else '*'
    return {
        'Access-Control-Allow-Origin': allow_origin,
        'Access-Control-Allow-Headers': 'Content-Type,Authorization',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
        'Vary': 'Origin',
    }


def respond(status, body, event):
    return {'statusCode': status, 'headers': cors_headers(event), 'body': json.dumps(body, cls=DecimalEncoder)}


def verify_jwt(token):
    """Verify a Cognito-issued JWT and return its claims. Raises on invalid token."""
    signing_key = _jwk_client.get_signing_key_from_jwt(token).key
    options = {'require': ['exp', 'iat', 'sub', 'token_use']}
    kwargs = {
        'algorithms': ['RS256'],
        'issuer': COGNITO_ISSUER,
        'options': options,
    }
    if COGNITO_APP_CLIENT_ID:
        kwargs['audience'] = COGNITO_APP_CLIENT_ID
    claims = jwt.decode(token, signing_key, **kwargs)
    if claims.get('token_use') not in ('id', 'access'):
        raise jwt.InvalidTokenError('Unexpected token_use')
    return claims


def get_identity(event):
    auth_header = (event.get('headers') or {}).get('Authorization') or (event.get('headers') or {}).get('authorization') or ''
    if not auth_header:
        logger.warning('auth.no_header')
        return None, None, False

    token = auth_header[7:] if auth_header.lower().startswith('bearer ') else auth_header

    try:
        claims = verify_jwt(token)
    except jwt.ExpiredSignatureError:
        logger.warning('auth.token_expired')
        return None, None, False
    except jwt.InvalidTokenError as e:
        logger.warning('auth.invalid_token: %s', str(e))
        return None, None, False
    except Exception as e:
        logger.error('auth.verify_failed: %s: %s', type(e).__name__, str(e))
        return None, None, False

    groups = claims.get('cognito:groups') or []
    nurse_id = claims.get('email') or claims.get('cognito:username') or claims.get('username') or claims.get('sub')

    org_id = None
    for group in groups:
        if group.startswith('org_'):
            org_id = group[len('org_'):]
            break

    if not org_id:
        logger.warning('auth.no_org_group: nurse_id=%s groups=%s', nurse_id, groups)
        return None, None, False
    if not nurse_id:
        logger.warning('auth.no_identity_claim')
        return None, None, False

    is_admin = 'role_admin' in groups
    return org_id, nurse_id, is_admin


def tenant_scope(org_id, nurse_id):
    """Deterministic short hash binding a resource to its owning nurse."""
    h = hashlib.sha256(f'{org_id}|{nurse_id}'.encode('utf-8')).hexdigest()
    return h[:16]


ANTI_HALLUCINATION = """
CRITICAL: Only document information explicitly stated in the conversation.
Do not infer, assume, or fabricate any clinical details.
If a section has no information from the conversation, use exactly the string "Not assessed this visit."
Never fill in plausible-sounding details that were not explicitly mentioned.
"""

JSON_RULES = """
Output rules — read carefully:
- Return ONLY valid JSON matching the exact shape below.
- No markdown. No backticks. No code fences. No preamble. No explanation. No trailing text.
- Every field must be present.
- For any field with no information from the conversation, use exactly the string "Not assessed this visit."
- Use plain strings for all string fields (no bullets, no section headers).
"""

ROUNDING_SHAPE = """{
  "chiefComplaint": "",
  "neurological": "",
  "respiratory": "",
  "cardiovascular": "",
  "gastrointestinal": "",
  "genitourinary": "",
  "integumentary": "",
  "musculoskeletal": "",
  "painAssessment": {
    "location": "",
    "scale": "",
    "character": "",
    "aggravating": "",
    "relieving": ""
  },
  "psychosocial": "",
  "patientEducation": "",
  "plan": ""
}"""

MEDICATION_SHAPE = """{
  "medicationAdministered": "",
  "preAdministrationAssessment": "",
  "patientResponse": "",
  "patientEducation": "",
  "nurseSignature": ""
}"""

PROCEDURE_SHAPE = """{
  "procedure": "",
  "indication": "",
  "consent": "",
  "procedureDetails": "",
  "specimenResults": "",
  "patientTolerance": "",
  "postProcedureAssessment": "",
  "nurseSignature": ""
}"""

SECTION_LABELS = {
    'chiefComplaint': 'CHIEF COMPLAINT',
    'neurological': 'NEUROLOGICAL',
    'respiratory': 'RESPIRATORY',
    'cardiovascular': 'CARDIOVASCULAR',
    'gastrointestinal': 'GASTROINTESTINAL',
    'genitourinary': 'GENITOURINARY',
    'integumentary': 'INTEGUMENTARY',
    'musculoskeletal': 'MUSCULOSKELETAL',
    'painAssessment': 'PAIN ASSESSMENT',
    'psychosocial': 'PSYCHOSOCIAL / BEHAVIORAL',
    'patientEducation': 'PATIENT EDUCATION',
    'plan': 'PLAN / FOLLOW-UP',
    'medicationAdministered': 'MEDICATION ADMINISTERED',
    'preAdministrationAssessment': 'PRE-ADMINISTRATION ASSESSMENT',
    'patientResponse': 'PATIENT RESPONSE',
    'nurseSignature': 'NURSE SIGNATURE',
    'procedure': 'PROCEDURE',
    'indication': 'INDICATION',
    'consent': 'CONSENT',
    'procedureDetails': 'PROCEDURE DETAILS',
    'specimenResults': 'SPECIMEN / RESULTS',
    'patientTolerance': 'PATIENT TOLERANCE',
    'postProcedureAssessment': 'POST-PROCEDURE ASSESSMENT',
}

SUB_LABELS = {
    'location': 'Location',
    'scale': 'Scale',
    'character': 'Character',
    'aggravating': 'Aggravating factors',
    'relieving': 'Relieving factors',
}


def build_prompt(transcript, mode):
    if mode == 'rounding':
        return f"""You are a clinical documentation assistant for nurses.
The following is a recorded conversation between a nurse and patient during a rounding assessment.
Speakers are labeled as Nurse and Patient.
Extract only clinically relevant information and produce a structured head-to-toe nursing assessment.
{ANTI_HALLUCINATION}
{JSON_RULES}
Shape:
{ROUNDING_SHAPE}

Field guidance:
- chiefComplaint: patient's stated reason for the encounter, in their own words when possible.
- neurological: level of consciousness, orientation, speech, motor/sensory findings, neuro symptoms.
- respiratory: breathing pattern, cough, shortness of breath, oxygen use, respiratory findings.
- cardiovascular: chest pain, palpitations, edema, pulses, cardiac findings.
- gastrointestinal: appetite, nausea/vomiting, bowel habits, abdominal pain, GI findings.
- genitourinary: urinary output, continence, urgency, dysuria, GU findings.
- integumentary: skin condition, wounds, incisions, drainage, rashes, edema.
- musculoskeletal: mobility, gait, strength, range of motion, falls, MSK findings.
- painAssessment.location / scale (0-10) / character (sharp, dull, throbbing, etc.) / aggravating / relieving.
- psychosocial: mood, affect, anxiety, coping, support system, behavioral findings.
- patientEducation: teaching the nurse delivered during the encounter.
- plan: nursing interventions planned, referrals, follow-up actions.

Use standard nursing language. Ignore greetings, small talk, and non-clinical exchanges.

Conversation:
{transcript}"""

    elif mode == 'medication':
        return f"""You are a clinical documentation assistant for nurses.
The following is a recorded conversation during a medication administration encounter.
Speakers are labeled as Nurse and Patient.
Extract only clinically relevant information and produce a structured medication administration note.
{ANTI_HALLUCINATION}
{JSON_RULES}
Shape:
{MEDICATION_SHAPE}

Field guidance:
- medicationAdministered: each medication with name, dose, route, time, and indication if mentioned.
- preAdministrationAssessment: allergies verified, vital signs checked, patient identity confirmed, relevant lab values.
- patientResponse: how the patient tolerated the medication, any reactions, complaints, or observations after administration.
- patientEducation: teaching about the medication — purpose, side effects, what to report.
- nurseSignature: "Administered by: [nurse to complete] — Date/Time: [nurse to complete]"

Use standard nursing/MAR language. Ignore greetings, small talk, and non-clinical exchanges.

Conversation:
{transcript}"""

    elif mode == 'procedure':
        return f"""You are a clinical documentation assistant for nurses.
The following is a recorded conversation during a clinical procedure or lab draw.
Speakers are labeled as Nurse and Patient.
Extract only clinically relevant information and produce a structured procedure note.
{ANTI_HALLUCINATION}
{JSON_RULES}
Shape:
{PROCEDURE_SHAPE}

Field guidance:
- procedure: name of the procedure or lab draw performed.
- indication: clinical reason the procedure was performed.
- consent: whether verbal or written consent was obtained and any relevant discussion.
- procedureDetails: steps, equipment, site, number of attempts, complications or difficulties.
- specimenResults: specimens collected, labs drawn, or immediate results.
- patientTolerance: pain level, cooperation, adverse reactions.
- postProcedureAssessment: patient's condition after the procedure, instructions, follow-up plan.
- nurseSignature: "Performed by: [nurse to complete] — Date/Time: [nurse to complete]"

Use standard nursing language. Ignore greetings, small talk, and non-clinical exchanges.

Conversation:
{transcript}"""

    else:
        return f"""You are a clinical documentation assistant for nurses.
The following is a recorded conversation between a nurse and patient.
Speakers are labeled as Nurse and Patient.
Extract only clinically relevant information and produce a structured rounding assessment.
{ANTI_HALLUCINATION}
{JSON_RULES}
Shape:
{ROUNDING_SHAPE}

Conversation:
{transcript}"""


def extract_json_object(text):
    """Extract a JSON object from model output, tolerating code fences or preamble."""
    if not text:
        raise ValueError('empty response')
    s = text.strip()
    start = s.find('{')
    end = s.rfind('}')
    if start < 0 or end <= start:
        raise ValueError('no JSON object found')
    return json.loads(s[start:end + 1])


def note_data_to_text(note_data):
    """Flatten a noteData dict into a plain-text version for clipboard/display."""
    lines = []
    for key, value in note_data.items():
        label = SECTION_LABELS.get(key, key)
        lines.append(label)
        if isinstance(value, dict):
            for sub_key, sub_value in value.items():
                sub_label = SUB_LABELS.get(sub_key, sub_key)
                text_value = str(sub_value).strip() if sub_value else ''
                lines.append(f"  {sub_label}: {text_value or 'Not assessed this visit.'}")
        else:
            text_value = str(value).strip() if value else ''
            lines.append(text_value or 'Not assessed this visit.')
        lines.append('')
    return '\n'.join(lines).strip()


def parse_transcript(data):
    """
    Build a speaker-labeled transcript from AWS Transcribe output.

    Speaker identification strategy (two signals, in priority order):

    1. QUESTION SIGNAL — whoever asks the first question in the opening
       segments is the nurse. Clinical encounters always begin with the
       nurse asking for name/DOB confirmation before the patient speaks
       at length. A '?' in the reconstructed segment text is a strong,
       reliable signal that survives verbose patient openings.

    2. TIME-DOMINANCE FALLBACK — if no question mark is found in the
       first 6 segments, fall back to whoever spoke the most in the
       first 60 seconds. This handles edge cases (very short recordings,
       no question punctuation detected by Transcribe).
    """
    items = data['results']['items']
    segments = data['results'].get('speaker_labels', {}).get('segments', [])

    if not segments:
        return ''

    # Build word lists per segment
    seg_entries = []
    for seg in segments:
        speaker = seg['speaker_label']
        start = float(seg['start_time'])
        end = float(seg['end_time'])
        words = [
            i['alternatives'][0]['content']
            for i in items
            if i.get('type') == 'pronunciation'
            and start <= float(i.get('start_time', 0)) <= end
        ]
        if words:
            seg_entries.append({
                'speaker': speaker,
                'start': start,
                'end': end,
                'words': words,
            })

    if not seg_entries:
        return ''

    def segment_text_with_punctuation(entry):
        """
        Reconstruct the full text of a segment including punctuation marks.
        AWS Transcribe emits punctuation as separate items with no start_time;
        they attach to the preceding pronunciation token in item order.
        We build a combined token list ordered by item position.
        """
        start = entry['start']
        end = entry['end']
        tokens = []
        in_segment = False
        for idx, i in enumerate(items):
            if i.get('type') == 'pronunciation':
                t = float(i.get('start_time', -1))
                if start <= t <= end:
                    in_segment = True
                    tokens.append(i['alternatives'][0]['content'])
                elif t > end and in_segment:
                    break
            elif i.get('type') == 'punctuation' and in_segment:
                if tokens:
                    tokens[-1] = tokens[-1] + i['alternatives'][0]['content']

        return ' '.join(tokens)

    # Signal 1: first question mark in opening segments → nurse
    nurse_speaker = None
    for entry in seg_entries[:6]:
        text = segment_text_with_punctuation(entry)
        if '?' in text:
            nurse_speaker = entry['speaker']
            logger.info('parse_transcript.nurse_by_question: speaker=%s text=%r', nurse_speaker, text[:80])
            break

    # Signal 2: time-dominance fallback
    if nurse_speaker is None:
        speaker_time = {}
        for seg in segments:
            start = float(seg['start_time'])
            end = float(seg['end_time'])
            if start >= 60.0:
                break
            capped_end = min(end, 60.0)
            duration = max(0.0, capped_end - start)
            speaker_time[seg['speaker_label']] = speaker_time.get(seg['speaker_label'], 0.0) + duration
        nurse_speaker = max(speaker_time, key=speaker_time.get) if speaker_time else 'spk_0'
        logger.info('parse_transcript.nurse_by_time: speaker=%s times=%s', nurse_speaker, speaker_time)

    labeled_lines = []
    for entry in seg_entries:
        label = 'Nurse' if entry['speaker'] == nurse_speaker else 'Patient'
        labeled_lines.append(f"{label}: {' '.join(entry['words'])}")

    return '\n'.join(labeled_lines)


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def handler(event, context):
    path = event.get('path')
    http_method = event.get('httpMethod')

    if http_method == 'OPTIONS':
        return {'statusCode': 200, 'headers': cors_headers(event), 'body': ''}

    try:
        body = json.loads(event.get('body') or '{}')
    except json.JSONDecodeError:
        return respond(400, {'error': 'Invalid JSON'}, event)

    # Public route — no auth required
    if path == '/signup' and http_method == 'POST':
        clinic_name = body.get('clinicName', '').strip()
        admin_email = body.get('adminEmail', '').strip()
        first_name = body.get('firstName', '').strip()
        last_name = body.get('lastName', '').strip()

        if not clinic_name or not admin_email or not first_name or not last_name:
            return respond(400, {'error': 'All fields are required'}, event)

        org_id = re.sub(r'[^a-z0-9]+', '-', clinic_name.lower()).strip('-')
        if not org_id:
            return respond(400, {'error': 'Invalid clinic name'}, event)

        cognito_client = boto3.client('cognito-idp', region_name='us-east-1')

        try:
            try:
                cognito_client.get_group(
                    GroupName=f'org_{org_id}',
                    UserPoolId=USER_POOL_ID
                )
                return respond(409, {'error': 'A clinic with this name already exists. Please contact support if this is your clinic.'}, event)
            except cognito_client.exceptions.ResourceNotFoundException:
                pass

            cognito_client.create_group(
                GroupName=f'org_{org_id}',
                UserPoolId=USER_POOL_ID,
                Description=f'{clinic_name} — created {now_iso()}'
            )

            cognito_client.admin_create_user(
                UserPoolId=USER_POOL_ID,
                Username=admin_email,
                UserAttributes=[
                    {'Name': 'email', 'Value': admin_email},
                    {'Name': 'email_verified', 'Value': 'true'},
                    {'Name': 'given_name', 'Value': first_name},
                    {'Name': 'family_name', 'Value': last_name},
                ],
                DesiredDeliveryMediums=['EMAIL']
            )

            cognito_client.admin_add_user_to_group(
                UserPoolId=USER_POOL_ID,
                Username=admin_email,
                GroupName=f'org_{org_id}'
            )
            cognito_client.admin_add_user_to_group(
                UserPoolId=USER_POOL_ID,
                Username=admin_email,
                GroupName='role_admin'
            )

            table = dynamodb.Table(NOTES_TABLE)
            table.put_item(Item={
                'orgId': org_id,
                'noteId': 'ORG_RECORD',
                'clinicName': clinic_name,
                'adminEmail': admin_email,
                'createdAt': now_iso(),
                'status': 'trial',
                'trialStarted': now_iso(),
            })

            return respond(200, {
                'message': 'Account created successfully',
                'orgId': org_id,
                'adminEmail': admin_email
            }, event)

        except cognito_client.exceptions.UsernameExistsException:
            return respond(409, {'error': 'An account with this email already exists.'}, event)
        except Exception:
            return respond(500, {'error': 'Signup failed'}, event)

    # All routes below require authentication
    org_id, nurse_id, is_admin = get_identity(event)
    if not org_id or not nurse_id:
        return respond(401, {'error': 'Unauthorized'}, event)

    scope = tenant_scope(org_id, nurse_id)

    if path == '/presign' and http_method == 'POST':
        audio_key = f"recordings/{org_id}/{scope}/{uuid.uuid4()}.webm"
        url = s3_client.generate_presigned_url(
            'put_object',
            Params={'Bucket': AUDIO_BUCKET, 'Key': audio_key, 'ContentType': 'audio/webm'},
            ExpiresIn=300
        )
        return respond(200, {'uploadUrl': url, 'audioKey': audio_key}, event)

    if path == '/transcribe' and http_method == 'POST':
        audio_key = body.get('audioKey')
        if not audio_key:
            return respond(400, {'error': 'audioKey is required'}, event)

        expected_prefix = f"recordings/{org_id}/{scope}/"
        if not audio_key.startswith(expected_prefix):
            return respond(403, {'error': 'Forbidden'}, event)

        job_name = f"nursechart-{scope}-{uuid.uuid4()}"
        transcribe.start_transcription_job(
            TranscriptionJobName=job_name,
            Media={'MediaFileUri': f"s3://{AUDIO_BUCKET}/{audio_key}"},
            MediaFormat='webm',
            LanguageCode='en-US',
            Settings={
                'ShowSpeakerLabels': True,
                'MaxSpeakerLabels': 2
            }
        )
        return respond(200, {'jobName': job_name, 'status': 'in_progress'}, event)

    if path == '/status' and http_method == 'GET':
        job_name = (event.get('queryStringParameters') or {}).get('jobName')
        if not job_name:
            return respond(400, {'error': 'jobName is required'}, event)

        if not job_name.startswith(f'nursechart-{scope}-'):
            return respond(403, {'error': 'Forbidden'}, event)

        result = transcribe.get_transcription_job(TranscriptionJobName=job_name)
        status = result['TranscriptionJob']['TranscriptionJobStatus']

        if status == 'COMPLETED':
            transcript_url = result['TranscriptionJob']['Transcript']['TranscriptFileUri']
            with urllib.request.urlopen(transcript_url) as r:
                data = json.loads(r.read().decode())
            transcript_text = parse_transcript(data)

            try:
                transcribe.delete_transcription_job(TranscriptionJobName=job_name)
            except Exception:
                pass

            if not transcript_text.strip():
                return respond(200, {'status': 'completed', 'transcript': '', 'empty': True}, event)

            return respond(200, {'status': 'completed', 'transcript': transcript_text}, event)

        elif status == 'FAILED':
            reason = result['TranscriptionJob'].get('FailureReason', 'Unknown')
            return respond(200, {'status': 'failed', 'error': f'Transcription failed: {reason}'}, event)

        else:
            return respond(200, {'status': 'in_progress'}, event)

    if path == '/generate' and http_method == 'POST':
        transcript = body.get('transcript')
        mode = body.get('mode', 'rounding')
        patient = body.get('patient') or {}

        if not isinstance(transcript, str) or not transcript.strip():
            return respond(400, {'error': 'transcript is required'}, event)
        if len(transcript) > MAX_TRANSCRIPT_CHARS:
            return respond(413, {'error': f'transcript exceeds {MAX_TRANSCRIPT_CHARS} characters'}, event)
        if mode not in ('rounding', 'medication', 'procedure'):
            return respond(400, {'error': 'invalid mode'}, event)
        if not isinstance(patient, dict):
            return respond(400, {'error': 'patient must be an object'}, event)

        prompt = build_prompt(transcript, mode)

        response = bedrock.invoke_model(
            modelId='amazon.nova-micro-v1:0',
            body=json.dumps({
                "messages": [{"role": "user", "content": [{"text": prompt}]}],
                "inferenceConfig": {"maxTokens": 2048}
            }),
            contentType='application/json'
        )
        response_body = json.loads(response['body'].read())
        raw_text = response_body['output']['message']['content'][0]['text']

        try:
            note_data = extract_json_object(raw_text)
        except (json.JSONDecodeError, ValueError) as e:
            logger.error('generate.json_parse_failed: %s: %s | raw=%r', type(e).__name__, str(e), raw_text[:500])
            return respond(502, {'error': 'Note generation failed. Please try again.'}, event)

        if not isinstance(note_data, dict):
            logger.error('generate.note_data_not_object: type=%s', type(note_data).__name__)
            return respond(502, {'error': 'Note generation failed. Please try again.'}, event)

        note_text = note_data_to_text(note_data)

        table = dynamodb.Table(NOTES_TABLE)
        ttl_epoch = int(datetime.now(timezone.utc).timestamp()) + 172800
        item = {
            'orgId': org_id,
            'noteId': str(uuid.uuid4()),
            'nurseId': nurse_id,
            'timestamp': now_iso(),
            'transcript': transcript,
            'noteData': note_data,
            'noteText': note_text,
            'mode': mode,
            'status': 'draft',
            'patient': patient,
            'ttl': ttl_epoch,
        }
        table.put_item(Item=item)
        return respond(200, item, event)

    if path == '/notes' and http_method == 'GET':
        try:
            table = dynamodb.Table(NOTES_TABLE)
            response = table.query(
                IndexName='nurseId-noteId-index',
                KeyConditionExpression=boto3.dynamodb.conditions.Key('nurseId').eq(nurse_id)
            )
            raw_items = [i for i in response.get('Items', []) if i.get('orgId') == org_id]

            items = []
            for item in raw_items:
                legacy_text = item.get('soapNote') or ''
                if 'Subjective' in legacy_text or 'Objective' in legacy_text:
                    try:
                        table.delete_item(Key={'orgId': item['orgId'], 'noteId': item['noteId']})
                    except Exception as e:
                        logger.warning('notes.legacy_purge_failed: %s: %s', type(e).__name__, str(e))
                    continue
                items.append(item)
        except Exception as e:
            logger.warning('notes.query_failed: %s: %s', type(e).__name__, str(e))
            items = []
        return respond(200, {'notes': items, 'count': len(items)}, event)

    if path == '/admin/nurses' and http_method == 'GET':
        if not is_admin:
            return respond(403, {'error': 'Forbidden'}, event)

        cognito_client = boto3.client('cognito-idp', region_name='us-east-1')
        response = cognito_client.list_users_in_group(
            UserPoolId=USER_POOL_ID,
            GroupName=f'org_{org_id}'
        )

        nurses = []
        for user in response.get('Users', []):
            attrs = {a['Name']: a['Value'] for a in user.get('Attributes', [])}
            nurses.append({
                'username': user['Username'],
                'email': attrs.get('email', ''),
                'status': user['UserStatus'],
                'enabled': user['Enabled'],
                'created': user['UserCreateDate'].isoformat(),
            })

        return respond(200, {'nurses': nurses, 'orgId': org_id}, event)

    if path == '/admin/invite' and http_method == 'POST':
        if not is_admin:
            return respond(403, {'error': 'Forbidden'}, event)

        email = (body.get('email') or '').strip()
        if not email or '@' not in email:
            return respond(400, {'error': 'valid email is required'}, event)

        cognito_client = boto3.client('cognito-idp', region_name='us-east-1')

        new_user = cognito_client.admin_create_user(
            UserPoolId=USER_POOL_ID,
            Username=email,
            UserAttributes=[
                {'Name': 'email', 'Value': email},
                {'Name': 'email_verified', 'Value': 'true'},
            ],
            DesiredDeliveryMediums=['EMAIL']
        )

        cognito_client.admin_add_user_to_group(
            UserPoolId=USER_POOL_ID,
            Username=email,
            GroupName=f'org_{org_id}'
        )

        return respond(200, {
            'message': f'Invited {email} to {org_id}',
            'username': new_user['User']['Username']
        }, event)

    if path == '/admin/deactivate' and http_method == 'POST':
        if not is_admin:
            return respond(403, {'error': 'Forbidden'}, event)

        email = (body.get('email') or '').strip()
        if not email:
            return respond(400, {'error': 'email is required'}, event)

        cognito_client = boto3.client('cognito-idp', region_name='us-east-1')

        try:
            groups_resp = cognito_client.admin_list_groups_for_user(
                UserPoolId=USER_POOL_ID,
                Username=email,
            )
        except cognito_client.exceptions.UserNotFoundException:
            return respond(404, {'error': 'User not found'}, event)

        target_groups = [g['GroupName'] for g in groups_resp.get('Groups', [])]
        if f'org_{org_id}' not in target_groups:
            return respond(403, {'error': 'Forbidden'}, event)

        cognito_client.admin_disable_user(
            UserPoolId=USER_POOL_ID,
            Username=email
        )

        return respond(200, {'message': f'Deactivated {email}'}, event)

    return respond(404, {'error': 'Route not found'}, event)

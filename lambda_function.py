import json
import boto3
import uuid
import os
import hashlib
import urllib.request
import re
from datetime import datetime, timezone

import jwt
from jwt import PyJWKClient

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
    return {'statusCode': status, 'headers': cors_headers(event), 'body': json.dumps(body)}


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
        return None, None, False

    token = auth_header[7:] if auth_header.lower().startswith('bearer ') else auth_header

    try:
        claims = verify_jwt(token)
    except Exception:
        return None, None, False

    groups = claims.get('cognito:groups') or []
    nurse_id = claims.get('email') or claims.get('cognito:username') or claims.get('username') or claims.get('sub')

    org_id = None
    for group in groups:
        if group.startswith('org_'):
            org_id = group[len('org_'):]
            break

    if not org_id or not nurse_id:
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
If a section has no information from the conversation, write exactly: 'Not documented.'
Never fill in plausible-sounding details that were not explicitly mentioned.
"""


def identify_speakers(raw_transcript):
    """
    Determine which speaker label (spk_0, spk_1) is the nurse vs the patient
    by sending the raw transcript to Bedrock for classification.

    Returns a dict like {'spk_0': 'Nurse', 'spk_1': 'Patient'}.
    Falls back to {'spk_0': 'Nurse', 'spk_1': 'Patient'} on any failure.
    """
    default_mapping = {'spk_0': 'Nurse', 'spk_1': 'Patient'}

    if not raw_transcript or not raw_transcript.strip():
        return default_mapping

    # Detect which speaker labels actually appear in the transcript.
    speakers_present = set()
    for line in raw_transcript.split('\n'):
        match = re.match(r'^(spk_\d+):', line)
        if match:
            speakers_present.add(match.group(1))

    if len(speakers_present) <= 1:
        # Only one speaker (or none) — no ambiguity to resolve.
        return default_mapping

    # Trim very long transcripts to control cost/latency on the classification call.
    classification_input = raw_transcript[:3000]

    classification_prompt = f"""You will read a short transcript of a clinical conversation between two speakers labeled spk_0 and spk_1. One is a nurse, one is a patient.

Identify which speaker is the nurse based on conversational cues such as:
- Asking clinical questions ("how are you feeling", "any pain", "let me check your blood pressure")
- Reporting clinical findings ("your blood pressure is", "lungs sound clear")
- Performing assessments or procedures
- Providing patient education or instructions

The patient typically:
- Reports symptoms or how they feel
- Answers questions
- Says things like "thank you nurse"

Respond with ONLY one of these two strings, nothing else:
spk_0_is_nurse
spk_1_is_nurse

Transcript:
{classification_input}"""

    try:
        response = bedrock.invoke_model(
            modelId='amazon.nova-micro-v1:0',
            body=json.dumps({
                "messages": [{"role": "user", "content": [{"text": classification_prompt}]}],
                "inferenceConfig": {"maxTokens": 20, "temperature": 0.0}
            }),
            contentType='application/json'
        )
        response_body = json.loads(response['body'].read())
        answer = response_body['output']['message']['content'][0]['text'].strip().lower()

        if 'spk_1_is_nurse' in answer:
            return {'spk_0': 'Patient', 'spk_1': 'Nurse'}
        elif 'spk_0_is_nurse' in answer:
            return {'spk_0': 'Nurse', 'spk_1': 'Patient'}
        else:
            # Unrecognized response — fall back safely.
            return default_mapping

    except Exception:
        # Any Bedrock failure falls back to the default mapping.
        return default_mapping


def relabel_transcript(raw_transcript, mapping):
    """
    Replace 'spk_X:' line prefixes with the role names from mapping.
    Lines whose speaker is not in the mapping are passed through unchanged.
    """
    if not raw_transcript:
        return raw_transcript

    output_lines = []
    for line in raw_transcript.split('\n'):
        match = re.match(r'^(spk_\d+):\s*(.*)$', line)
        if match:
            speaker_label = match.group(1)
            content = match.group(2)
            role = mapping.get(speaker_label, speaker_label)
            output_lines.append(f"{role}: {content}")
        else:
            output_lines.append(line)
    return '\n'.join(output_lines)


def build_prompt(transcript, mode):
    if mode == 'rounding':
        return f"""You are a clinical documentation assistant for nurses.
The following is a recorded conversation between a nurse and patient during a rounding assessment.
Speakers are labeled as Nurse and Patient.
Convert the conversation into a structured nursing assessment note in the format below.
DO NOT use SOAP format. DO NOT use the headers Subjective, Objective, Assessment, or Plan as section labels — only the body system headers and the two outer sections specified below.
{ANTI_HALLUCINATION}
Use exactly this structure with these exact section headers:

PATIENT REPORT:
Briefly summarize what the patient reported in their own experience — chief complaint, symptoms, pain (with scale if mentioned), and any relevant history they shared. 2-4 sentences. Write 'Not documented.' if the patient did not share anything.

VITAL SIGNS:
List any vital signs mentioned (BP, HR, RR, SpO2, temperature, pain). One per line. Write 'Not documented.' if none mentioned.

NEUROLOGICAL:
Document level of consciousness, orientation, speech, mood, any neurological symptoms discussed. Write 'Not assessed.' if not discussed.

CARDIOVASCULAR:
Document heart sounds, peripheral pulses, edema, capillary refill, chest pain. Write 'Not assessed.' if not discussed.

RESPIRATORY:
Document breath sounds, respiratory effort, oxygen use, cough, shortness of breath. Write 'Not assessed.' if not discussed.

GASTROINTESTINAL:
Document appetite, nausea, bowel sounds, last bowel movement, abdominal findings. Write 'Not assessed.' if not discussed.

GENITOURINARY:
Document urinary output, continence, catheter status, any GU symptoms. Write 'Not assessed.' if not discussed.

MUSCULOSKELETAL:
Document mobility, gait, strength, range of motion, fall risk concerns. Write 'Not assessed.' if not discussed.

INTEGUMENTARY:
Document skin condition, color, turgor, wounds, pressure points, dressings. Write 'Not assessed.' if not discussed.

PSYCHOSOCIAL:
Document mood, affect, support system, coping, emotional state. Write 'Not assessed.' if not discussed.

NURSING ACTIONS AND PLAN:
Document any nursing interventions performed, patient education provided, and follow-up actions planned. Write 'Not documented.' if none discussed.

Use standard nursing language. Ignore greetings, small talk, and non-clinical exchanges. Do not output any section headers other than the ones listed above.

Conversation:
{transcript}"""

    elif mode == 'medication':
        return f"""You are a clinical documentation assistant for nurses.
The following is a recorded conversation during a medication administration encounter.
Speakers are labeled as Nurse and Patient.
Extract only the clinically relevant information and convert it into a structured medication administration note.
{ANTI_HALLUCINATION}
Use these clearly labeled sections:

MEDICATION ADMINISTERED:
List each medication with: name, dose, route, time, and indication if mentioned.

PRE-ADMINISTRATION ASSESSMENT:
Document any allergies verified, vital signs checked, patient identity confirmed (two identifiers), and relevant lab values discussed.

PATIENT RESPONSE:
Document how the patient tolerated the medication, any immediate reactions, complaints, or observations noted after administration.

PATIENT EDUCATION:
Document any teaching provided about the medication — purpose, side effects, what to report.

NURSE SIGNATURE LINE:
Administered by: [nurse to complete]
Date/Time: [nurse to complete]

Use standard nursing/MAR language. If information for a section is not present, write 'Not documented.'
Ignore greetings, small talk, and non-clinical exchanges.

Conversation:
{transcript}"""

    elif mode == 'procedure':
        return f"""You are a clinical documentation assistant for nurses.
The following is a recorded conversation during a clinical procedure or lab draw.
Speakers are labeled as Nurse and Patient.
Extract only the clinically relevant information and convert it into a structured procedure note.
{ANTI_HALLUCINATION}
Use these clearly labeled sections:

PROCEDURE:
Document the name of the procedure or lab draw performed.

INDICATION:
Document the clinical reason the procedure was performed.

CONSENT:
Document whether verbal or written consent was obtained and any relevant discussion.

PROCEDURE DETAILS:
Document the steps performed, equipment used, site if applicable, number of attempts, and any complications or difficulties encountered.

SPECIMEN / RESULTS:
Document any specimens collected, labs drawn, or immediate results if available.

PATIENT TOLERANCE:
Document how the patient tolerated the procedure — pain level, cooperation, adverse reactions.

POST-PROCEDURE ASSESSMENT:
Document the patient's condition after the procedure, any instructions given, and follow-up plan.

NURSE SIGNATURE LINE:
Performed by: [nurse to complete]
Date/Time: [nurse to complete]

Use standard nursing language. If information for a section is not present, write 'Not documented.'
Ignore greetings, small talk, and non-clinical exchanges.

Conversation:
{transcript}"""

    else:
        return f"""You are a clinical documentation assistant for nurses.
The following is a recorded conversation between a nurse and patient.
Speakers are labeled as Nurse and Patient.
Extract only the clinically relevant information and convert it into a structured nursing SOAP note.
{ANTI_HALLUCINATION}
Use four clearly labeled sections: Subjective, Objective, Assessment, and Plan.
Use standard nursing language. If information for a section is not present, write 'Not documented.'
Ignore greetings, small talk, and non-clinical exchanges.

Conversation:
{transcript}"""


def parse_transcript(data):
    """
    Build a transcript with raw spk_0/spk_1 labels (not Nurse/Patient).
    Speaker identification happens later in /generate.
    """
    items = data['results']['items']
    segments = data['results'].get('speaker_labels', {}).get('segments', [])
    labeled_lines = []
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
            labeled_lines.append(f"{speaker}: {' '.join(words)}")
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
            raw_transcript = parse_transcript(data)

            try:
                transcribe.delete_transcription_job(TranscriptionJobName=job_name)
            except Exception:
                # Non-fatal: leaves the completed job behind for later GC.
                pass

            if not raw_transcript.strip():
                return respond(200, {'status': 'completed', 'transcript': '', 'empty': True}, event)

            # Identify which speaker is the nurse and relabel before returning.
            mapping = identify_speakers(raw_transcript)
            transcript_text = relabel_transcript(raw_transcript, mapping)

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

        # If the transcript still has raw spk_X labels, identify and relabel them.
        # If the frontend has already passed in Nurse/Patient labels, this is a no-op.
        if re.search(r'^spk_\d+:', transcript, re.MULTILINE):
            mapping = identify_speakers(transcript)
            labeled_transcript = relabel_transcript(transcript, mapping)
        else:
            labeled_transcript = transcript

        prompt = build_prompt(labeled_transcript, mode)

        response = bedrock.invoke_model(
            modelId='amazon.nova-micro-v1:0',
            body=json.dumps({
                "messages": [{"role": "user", "content": [{"text": prompt}]}],
                "inferenceConfig": {"maxTokens": 1024}
            }),
            contentType='application/json'
        )
        response_body = json.loads(response['body'].read())
        note_text = response_body['output']['message']['content'][0]['text']

        table = dynamodb.Table(NOTES_TABLE)
        item = {
            'orgId': org_id,
            'noteId': str(uuid.uuid4()),
            'nurseId': nurse_id,
            'timestamp': now_iso(),
            'transcript': labeled_transcript,
            'soapNote': note_text,
            'mode': mode,
            'status': 'draft',
            'patient': patient,
        }
        table.put_item(Item=item)
        return respond(200, item, event)

    if path == '/notes' and http_method == 'GET':
        table = dynamodb.Table(NOTES_TABLE)
        response = table.query(
            IndexName='nurseId-noteId-index',
            KeyConditionExpression=boto3.dynamodb.conditions.Key('nurseId').eq(nurse_id)
        )
        items = [i for i in response.get('Items', []) if i.get('orgId') == org_id]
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

        # Verify the target belongs to the admin's org before disabling.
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

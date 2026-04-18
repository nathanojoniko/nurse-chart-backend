import json
import boto3
import uuid
import os
import time
import urllib.request
import base64
import re
from datetime import datetime

s3_client = boto3.client('s3', region_name='us-east-1')
transcribe = boto3.client('transcribe', region_name='us-east-1')
bedrock = boto3.client('bedrock-runtime', region_name='us-east-1')
dynamodb = boto3.resource('dynamodb')

AUDIO_BUCKET = os.environ.get('AUDIO_BUCKET', 'nurse-chart-audio-658150330788')
NOTES_TABLE = os.environ.get('NOTES_TABLE', 'nurse-chart-notes-dev')
USER_POOL_ID = os.environ.get('USER_POOL_ID', 'us-east-1_1YmX0W5wu')

CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS'
}

def respond(status, body):
    return {'statusCode': status, 'headers': CORS, 'body': json.dumps(body)}

def decode_jwt_claims(token):
    try:
        parts = token.split('.')
        if len(parts) != 3:
            return {}
        padding = 4 - len(parts[1]) % 4
        payload = parts[1] + ('=' * padding)
        decoded = base64.urlsafe_b64decode(payload)
        return json.loads(decoded)
    except Exception:
        return {}

def get_identity(event):
    auth_header = event.get('headers', {}).get('Authorization', '')
    if not auth_header:
        return None, None, False

    claims = decode_jwt_claims(auth_header)
    groups = claims.get('cognito:groups', [])
    nurse_id = claims.get('email') or claims.get('username') or claims.get('sub', 'unknown')

    org_id = None
    for group in groups:
        if group.startswith('org_'):
            org_id = group.replace('org_', '')
            break

    if not org_id and nurse_id and '@' in nurse_id:
        domain = nurse_id.split('@')[1]
        org_id = domain.split('.')[0]

    if not org_id:
        org_id = 'dev-org'

    is_admin = 'role_admin' in groups
    return org_id, nurse_id, is_admin

ANTI_HALLUCINATION = """
CRITICAL: Only document information explicitly stated in the conversation.
Do not infer, assume, or fabricate any clinical details.
If a section has no information from the conversation, write exactly: 'Not documented.'
Never fill in plausible-sounding details that were not explicitly mentioned.
"""

def build_prompt(transcript, mode):
    if mode == 'rounding':
        return f"""You are a clinical documentation assistant for nurses.
The following is a recorded conversation between a nurse and patient during a rounding assessment.
Speakers are labeled as Nurse and Patient.
Extract only the clinically relevant information and convert it into a structured head-to-toe nursing SOAP note.
{ANTI_HALLUCINATION}
Use these four clearly labeled sections:

SUBJECTIVE:
Document chief complaint, symptoms reported by patient, pain scale if mentioned, and relevant history discussed.

OBJECTIVE:
Document any vital signs, physical findings, and head-to-toe system findings mentioned:
- Neurological
- Cardiovascular
- Respiratory
- Gastrointestinal
- Genitourinary
- Musculoskeletal
- Integumentary
- Psychosocial
Only include systems that were discussed. Write 'Not assessed' for others.

ASSESSMENT:
Document nursing diagnoses or clinical impressions based on findings.

PLAN:
Document nursing interventions, patient education provided, and follow-up actions.

Use standard nursing language. If information for a section is not present, write 'Not documented.'
Ignore greetings, small talk, and non-clinical exchanges.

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
            label = 'Nurse' if speaker == 'spk_0' else 'Patient'
            labeled_lines.append(f"{label}: {' '.join(words)}")
    return '\n'.join(labeled_lines)

def handler(event, context):
    path = event.get('path')
    http_method = event.get('httpMethod')

    if http_method == 'OPTIONS':
        return {'statusCode': 200, 'headers': CORS, 'body': ''}

    try:
        body = json.loads(event.get('body') or '{}')
    except json.JSONDecodeError:
        return respond(400, {'error': 'Invalid JSON'})

    # Public route — no auth required
    if path == '/signup' and http_method == 'POST':
        clinic_name = body.get('clinicName', '').strip()
        admin_email = body.get('adminEmail', '').strip()
        first_name = body.get('firstName', '').strip()
        last_name = body.get('lastName', '').strip()

        if not clinic_name or not admin_email or not first_name or not last_name:
            return respond(400, {'error': 'All fields are required'})

        org_id = re.sub(r'[^a-z0-9]+', '-', clinic_name.lower()).strip('-')
        if not org_id:
            return respond(400, {'error': 'Invalid clinic name'})

        cognito_client = boto3.client('cognito-idp', region_name='us-east-1')

        try:
            # Check if org already exists
            try:
                cognito_client.get_group(
                    GroupName=f'org_{org_id}',
                    UserPoolId=USER_POOL_ID
                )
                return respond(409, {'error': 'A clinic with this name already exists. Please contact support if this is your clinic.'})
            except cognito_client.exceptions.ResourceNotFoundException:
                pass

            # Create org group
            cognito_client.create_group(
                GroupName=f'org_{org_id}',
                UserPoolId=USER_POOL_ID,
                Description=f'{clinic_name} — created {datetime.utcnow().isoformat()}'
            )

            # Create admin user
            cognito_client.admin_create_user(
                UserPoolId=USER_POOL_ID,
                Username=admin_email,
                UserAttributes=[
                    {'Name': 'email', 'Value': admin_email},
                    {'Name': 'given_name', 'Value': first_name},
                    {'Name': 'family_name', 'Value': last_name},
                ],
                DesiredDeliveryMediums=['EMAIL']
            )

            # Add to org group and admin role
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

            # Save org record to DynamoDB
            table = dynamodb.Table(NOTES_TABLE)
            table.put_item(Item={
                'orgId': org_id,
                'noteId': 'ORG_RECORD',
                'clinicName': clinic_name,
                'adminEmail': admin_email,
                'createdAt': datetime.utcnow().isoformat(),
                'status': 'trial',
                'trialStarted': datetime.utcnow().isoformat(),
            })

            return respond(200, {
                'message': 'Account created successfully',
                'orgId': org_id,
                'adminEmail': admin_email
            })

        except cognito_client.exceptions.UsernameExistsException:
            return respond(409, {'error': 'An account with this email already exists.'})
        except Exception as e:
            return respond(500, {'error': f'Signup failed: {str(e)}'})

    # All routes below require authentication
    org_id, nurse_id, is_admin = get_identity(event)
    if not org_id or not nurse_id:
        return respond(401, {'error': 'Unauthorized'})

    if path == '/presign' and http_method == 'POST':
        try:
            audio_key = f"recordings/{org_id}/{nurse_id}/{uuid.uuid4()}.webm"
            url = s3_client.generate_presigned_url(
                'put_object',
                Params={'Bucket': AUDIO_BUCKET, 'Key': audio_key, 'ContentType': 'audio/webm'},
                ExpiresIn=300
            )
            return respond(200, {'uploadUrl': url, 'audioKey': audio_key})
        except Exception as e:
            return respond(500, {'error': 'Failed to generate upload URL'})

    if path == '/transcribe' and http_method == 'POST':
        audio_key = body.get('audioKey')
        if not audio_key:
            return respond(400, {'error': 'audioKey is required'})

        try:
            job_name = f"nursechart-{uuid.uuid4()}"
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
            return respond(200, {'jobName': job_name, 'status': 'in_progress'})
        except Exception as e:
            return respond(500, {'error': 'Failed to start transcription'})

    if path == '/status' and http_method == 'GET':
        job_name = (event.get('queryStringParameters') or {}).get('jobName')
        if not job_name:
            return respond(400, {'error': 'jobName is required'})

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
                return respond(200, {'status': 'completed', 'transcript': '', 'empty': True})

            return respond(200, {'status': 'completed', 'transcript': transcript_text})

        elif status == 'FAILED':
            reason = result['TranscriptionJob'].get('FailureReason', 'Unknown')
            return respond(200, {'status': 'failed', 'error': f'Transcription failed: {reason}'})

        else:
            return respond(200, {'status': 'in_progress'})

    if path == '/generate' and http_method == 'POST':
        transcript = body.get('transcript')
        mode = body.get('mode', 'rounding')
        patient = body.get('patient', {})

        if not transcript:
            return respond(400, {'error': 'transcript is required'})

        prompt = build_prompt(transcript, mode)

        try:
            response = bedrock.invoke_model(
                modelId=os.environ.get('BEDROCK_MODEL_ID', 'amazon.nova-micro-v1:0'),
                body=json.dumps({
                    "messages": [{"role": "user", "content": [{"text": prompt}]}],
                    "inferenceConfig": {"maxTokens": 1024}
                }),
                contentType='application/json'
            )
            response_body = json.loads(response['body'].read())
            note_text = response_body['output']['message']['content'][0]['text']
        except Exception as e:
            return respond(500, {'error': 'Failed to generate note'})

        try:
            table = dynamodb.Table(NOTES_TABLE)
            item = {
                'orgId': org_id,
                'noteId': str(uuid.uuid4()),
                'nurseId': nurse_id,
                'timestamp': datetime.utcnow().isoformat(),
                'transcript': transcript,
                'soapNote': note_text,
                'mode': mode,
                'status': 'draft',
                'patient': patient,
            }
            table.put_item(Item=item)
        except Exception as e:
            return respond(500, {'error': 'Failed to save note'})

        return respond(200, item)

    if path == '/notes' and http_method == 'GET':
        table = dynamodb.Table(NOTES_TABLE)
        response = table.query(
            IndexName='nurseId-noteId-index',
            KeyConditionExpression=boto3.dynamodb.conditions.Key('nurseId').eq(nurse_id)
        )
        return respond(200, {'notes': response.get('Items', []), 'count': response.get('Count', 0)})

    if path == '/admin/nurses' and http_method == 'GET':
        if not is_admin:
            return respond(403, {'error': 'Forbidden'})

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

        return respond(200, {'nurses': nurses, 'orgId': org_id})

    if path == '/admin/invite' and http_method == 'POST':
        if not is_admin:
            return respond(403, {'error': 'Forbidden'})

        email = body.get('email')
        if not email:
            return respond(400, {'error': 'email is required'})

        cognito_client = boto3.client('cognito-idp', region_name='us-east-1')

        try:
            new_user = cognito_client.admin_create_user(
                UserPoolId=USER_POOL_ID,
                Username=email,
                UserAttributes=[{'Name': 'email', 'Value': email}],
                DesiredDeliveryMediums=['EMAIL']
            )
            cognito_client.admin_add_user_to_group(
                UserPoolId=USER_POOL_ID,
                Username=email,
                GroupName=f'org_{org_id}'
            )
        except cognito_client.exceptions.UsernameExistsException:
            return respond(409, {'error': 'A user with this email already exists.'})
        except Exception as e:
            return respond(500, {'error': 'Failed to invite user'})

        return respond(200, {
            'message': f'Invited {email} to {org_id}',
            'username': new_user['User']['Username']
        })

    if path == '/admin/deactivate' and http_method == 'POST':
        if not is_admin:
            return respond(403, {'error': 'Forbidden'})

        email = body.get('email')
        if not email:
            return respond(400, {'error': 'email is required'})

        cognito_client = boto3.client('cognito-idp', region_name='us-east-1')

        try:
            cognito_client.admin_disable_user(
                UserPoolId=USER_POOL_ID,
                Username=email
            )
        except cognito_client.exceptions.UserNotFoundException:
            return respond(404, {'error': 'User not found'})
        except Exception as e:
            return respond(500, {'error': 'Failed to deactivate user'})

        return respond(200, {'message': f'Deactivated {email}'})

    return respond(404, {'error': 'Route not found'})
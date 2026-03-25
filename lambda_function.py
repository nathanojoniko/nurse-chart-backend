import json
import boto3
import uuid
import os
import time
import urllib.request
import base64
from datetime import datetime

s3_client = boto3.client('s3', region_name='us-east-1')
transcribe = boto3.client('transcribe', region_name='us-east-1')
bedrock = boto3.client('bedrock-runtime', region_name='us-east-1')
dynamodb = boto3.resource('dynamodb')

AUDIO_BUCKET = os.environ.get('AUDIO_BUCKET', 'nurse-chart-audio-658150330788')
NOTES_TABLE = os.environ.get('NOTES_TABLE', 'nurse-chart-notes-dev')
USER_POOL_ID = os.environ.get('USER_POOL_ID', '')
COGNITO_CLIENT_ID = os.environ.get('COGNITO_CLIENT_ID', '')
AWS_REGION = 'us-east-1'

CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS'
}

_jwks_cache = None

def get_jwks():
    global _jwks_cache
    if _jwks_cache:
        return _jwks_cache
    url = f"https://cognito-idp.{AWS_REGION}.amazonaws.com/{USER_POOL_ID}/.well-known/jwks.json"
    with urllib.request.urlopen(url) as r:
        _jwks_cache = json.loads(r.read().decode())
    return _jwks_cache

def base64url_decode(s):
    s += '=' * (4 - len(s) % 4)
    return base64.urlsafe_b64decode(s)

def verify_jwt(token):
    try:
        header_b64, payload_b64, sig_b64 = token.split('.')
    except ValueError:
        raise ValueError("Malformed token")

    header = json.loads(base64url_decode(header_b64))
    payload = json.loads(base64url_decode(payload_b64))

    if payload.get('exp', 0) < time.time():
        raise ValueError("Token expired")

    token_use = payload.get('token_use')
    if token_use not in ('id', 'access'):
        raise ValueError(f"Invalid token_use: {token_use}")

    jwks = get_jwks()
    kid = header.get('kid')
    key = next((k for k in jwks['keys'] if k['kid'] == kid), None)
    if not key:
        raise ValueError("Public key not found")

    from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicNumbers
    from cryptography.hazmat.backends import default_backend
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import padding

    def b64_to_int(b64):
        return int.from_bytes(base64url_decode(b64), 'big')

    pub_key = RSAPublicNumbers(
        e=b64_to_int(key['e']),
        n=b64_to_int(key['n'])
    ).public_key(default_backend())

    message = f"{header_b64}.{payload_b64}".encode()
    signature = base64url_decode(sig_b64)

    pub_key.verify(signature, message, padding.PKCS1v15(), hashes.SHA256())
    return payload


def get_nurse_id(event):
    auth = event.get('headers', {}).get('Authorization') or \
           event.get('headers', {}).get('authorization', '')
    if not auth.startswith('Bearer '):
        raise ValueError("Missing Authorization header")
    token = auth[7:]
    payload = verify_jwt(token)
    return payload.get('sub')


def respond(status, body):
    return {'statusCode': status, 'headers': CORS, 'body': json.dumps(body)}


def handler(event, context):
    path = event.get('path')
    http_method = event.get('httpMethod')

    if http_method == 'OPTIONS':
        return {'statusCode': 200, 'headers': CORS, 'body': ''}

    if path == '/auth/login' and http_method == 'POST':
        return handle_login(event)

    if path == '/auth/set-password' and http_method == 'POST':
        return handle_set_password(event)

    try:
        nurse_id = get_nurse_id(event)
    except ValueError as e:
        return respond(401, {'error': str(e)})

    try:
        body = json.loads(event.get('body') or '{}')
    except json.JSONDecodeError:
        return respond(400, {'error': 'Invalid JSON'})

    if path == '/presign' and http_method == 'POST':
        audio_key = f"recordings/{nurse_id}/{uuid.uuid4()}.webm"
        url = s3_client.generate_presigned_url(
            'put_object',
            Params={'Bucket': AUDIO_BUCKET, 'Key': audio_key, 'ContentType': 'audio/webm'},
            ExpiresIn=300
        )
        return respond(200, {'uploadUrl': url, 'audioKey': audio_key})

    if path == '/transcribe' and http_method == 'POST':
        audio_key = body.get('audioKey')
        if not audio_key:
            return respond(400, {'error': 'audioKey is required'})

        job_name = f"nursechart-{uuid.uuid4()}"
        transcribe.start_transcription_job(
            TranscriptionJobName=job_name,
            Media={'MediaFileUri': f"s3://{AUDIO_BUCKET}/{audio_key}"},
            MediaFormat='webm',
            LanguageCode='en-US',
            Settings={'ShowSpeakerLabels': True, 'MaxSpeakerLabels': 2}
        )

        for _ in range(55):
            result = transcribe.get_transcription_job(TranscriptionJobName=job_name)
            status = result['TranscriptionJob']['TranscriptionJobStatus']

            if status == 'COMPLETED':
                transcript_url = result['TranscriptionJob']['Transcript']['TranscriptFileUri']
                with urllib.request.urlopen(transcript_url) as r:
                    data = json.loads(r.read().decode())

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

                transcript_text = '\n'.join(labeled_lines)
                try:
                    transcribe.delete_transcription_job(TranscriptionJobName=job_name)
                except:
                    pass

                return respond(200, {
                    'transcript': transcript_text,
                    'nurseId': nurse_id,
                    'audioKey': audio_key,
                    'status': 'completed'
                })

            elif status == 'FAILED':
                reason = result['TranscriptionJob'].get('FailureReason', 'Unknown')
                return respond(500, {'error': f'Transcription failed: {reason}'})

            time.sleep(1)

        return respond(202, {'message': 'Still processing', 'jobName': job_name})

    if path == '/generate' and http_method == 'POST':
        transcript = body.get('transcript')
        if not transcript:
            return respond(400, {'error': 'transcript is required'})

        prompt = f"""You are a clinical documentation assistant for nurses.
The following is a recorded conversation between a nurse and patient during a clinical assessment.
Speakers are labeled as Nurse and Patient.
Extract only the clinically relevant information and convert it into a structured SOAP note.
Use four clearly labeled sections: Subjective, Objective, Assessment, and Plan.
Use standard clinical language. If information for a section is not present, write 'Not documented.'
Ignore greetings, small talk, and non-clinical exchanges.

Conversation:
{transcript}"""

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
            'nurseId': nurse_id,
            'noteId': str(uuid.uuid4()),
            'timestamp': datetime.utcnow().isoformat(),
            'transcript': transcript,
            'soapNote': note_text,
            'status': 'draft'
        }
        table.put_item(Item=item)
        return respond(200, item)

    if path == '/notes' and http_method == 'GET':
        table = dynamodb.Table(NOTES_TABLE)
        result = table.query(
            KeyConditionExpression=boto3.dynamodb.conditions.Key('nurseId').eq(nurse_id)
        )
        return respond(200, {'notes': result.get('Items', []), 'count': result.get('Count', 0)})

    return respond(404, {'error': 'Route not found'})


def handle_login(event):
    try:
        body = json.loads(event.get('body') or '{}')
    except json.JSONDecodeError:
        return respond(400, {'error': 'Invalid JSON'})

    email = body.get('email')
    password = body.get('password')

    if not email or not password:
        return respond(400, {'error': 'email and password required'})

    cognito = boto3.client('cognito-idp', region_name=AWS_REGION)
    try:
        result = cognito.initiate_auth(
            AuthFlow='USER_PASSWORD_AUTH',
            AuthParameters={'USERNAME': email, 'PASSWORD': password},
            ClientId=COGNITO_CLIENT_ID
        )

        if result.get('ChallengeName') == 'NEW_PASSWORD_REQUIRED':
            return respond(200, {
                'challenge': 'NEW_PASSWORD_REQUIRED',
                'session': result['Session']
            })

        tokens = result['AuthenticationResult']
        return respond(200, {
            'idToken': tokens['IdToken'],
            'accessToken': tokens['AccessToken'],
            'refreshToken': tokens['RefreshToken'],
            'expiresIn': tokens['ExpiresIn']
        })

    except cognito.exceptions.NotAuthorizedException:
        return respond(401, {'error': 'Invalid email or password'})
    except cognito.exceptions.UserNotFoundException:
        return respond(401, {'error': 'Invalid email or password'})
    except Exception as e:
        return respond(500, {'error': str(e)})


def handle_set_password(event):
    try:
        body = json.loads(event.get('body') or '{}')
    except json.JSONDecodeError:
        return respond(400, {'error': 'Invalid JSON'})

    email = body.get('email')
    new_password = body.get('newPassword')
    session = body.get('session')

    if not all([email, new_password, session]):
        return respond(400, {'error': 'email, newPassword, and session required'})

    cognito = boto3.client('cognito-idp', region_name=AWS_REGION)
    try:
        result = cognito.respond_to_auth_challenge(
            ClientId=COGNITO_CLIENT_ID,
            ChallengeName='NEW_PASSWORD_REQUIRED',
            Session=session,
            ChallengeResponses={
                'USERNAME': email,
                'NEW_PASSWORD': new_password
            }
        )
        tokens = result['AuthenticationResult']
        return respond(200, {
            'idToken': tokens['IdToken'],
            'accessToken': tokens['AccessToken'],
            'refreshToken': tokens['RefreshToken'],
        })
    except Exception as e:
        return respond(400, {'error': str(e)})
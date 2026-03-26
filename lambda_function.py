import json
import boto3
import uuid
import os
import time
import urllib.request
from datetime import datetime

s3_client = boto3.client('s3', region_name='us-east-1')
transcribe = boto3.client('transcribe', region_name='us-east-1')
bedrock = boto3.client('bedrock-runtime', region_name='us-east-1')
dynamodb = boto3.resource('dynamodb')

AUDIO_BUCKET = os.environ.get('AUDIO_BUCKET', 'nurse-chart-audio-658150330788')
NOTES_TABLE = os.environ.get('NOTES_TABLE', 'nurse-chart-notes-dev')

CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS'
}

def respond(status, body):
    return {'statusCode': status, 'headers': CORS, 'body': json.dumps(body)}

def get_org_id(nurse_id):
    if nurse_id and '@' in nurse_id:
        domain = nurse_id.split('@')[1]
        org = domain.split('.')[0]
        return org
    return 'dev-org'

def build_prompt(transcript, mode):
    if mode == 'rounding':
        return f"""You are a clinical documentation assistant for nurses.
The following is a recorded conversation between a nurse and patient during a rounding assessment.
Speakers are labeled as Nurse and Patient.
Extract only the clinically relevant information and convert it into a structured head-to-toe nursing SOAP note.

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

    if path == '/presign' and http_method == 'POST':
        nurse_id = body.get('nurseId', 'unknown')
        audio_key = f"recordings/{nurse_id}/{uuid.uuid4()}.webm"
        url = s3_client.generate_presigned_url(
            'put_object',
            Params={'Bucket': AUDIO_BUCKET, 'Key': audio_key, 'ContentType': 'audio/webm'},
            ExpiresIn=300
        )
        return respond(200, {'uploadUrl': url, 'audioKey': audio_key})

    # START transcription job and return immediately
    if path == '/transcribe' and http_method == 'POST':
        audio_key = body.get('audioKey')
        nurse_id = body.get('nurseId', 'unknown')
        if not audio_key:
            return respond(400, {'error': 'audioKey is required'})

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
        # Return immediately with jobName — frontend will poll /status
        return respond(200, {
            'jobName': job_name,
            'nurseId': nurse_id,
            'audioKey': audio_key,
            'status': 'in_progress'
        })

    # POLL transcription job status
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
            except:
                pass

            if not transcript_text.strip():
                return respond(200, {
                    'status': 'completed',
                    'transcript': '',
                    'empty': True
                })

            return respond(200, {
                'status': 'completed',
                'transcript': transcript_text
            })

        elif status == 'FAILED':
            reason = result['TranscriptionJob'].get('FailureReason', 'Unknown')
            return respond(200, {
                'status': 'failed',
                'error': f'Transcription failed: {reason}'
            })

        else:
            return respond(200, {'status': 'in_progress'})

    if path == '/generate' and http_method == 'POST':
        transcript = body.get('transcript')
        nurse_id = body.get('nurseId', 'unknown')
        mode = body.get('mode', 'rounding')
        patient = body.get('patient', {})

        if not transcript:
            return respond(400, {'error': 'transcript is required'})

        prompt = build_prompt(transcript, mode)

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

        org_id = get_org_id(nurse_id)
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
        return respond(200, item)

    if path == '/notes' and http_method == 'GET':
        nurse_id = (event.get('queryStringParameters') or {}).get('nurseId', 'unknown')
        table = dynamodb.Table(NOTES_TABLE)
        response = table.query(
            IndexName='nurseId-noteId-index',
            KeyConditionExpression=boto3.dynamodb.conditions.Key('nurseId').eq(nurse_id)
        )
        return respond(200, {'notes': response.get('Items', []), 'count': response.get('Count', 0)})

    return respond(404, {'error': 'Route not found'})
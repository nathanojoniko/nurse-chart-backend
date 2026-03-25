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

        for _ in range(55):
            result = transcribe.get_transcription_job(TranscriptionJobName=job_name)
            status = result['TranscriptionJob']['TranscriptionJobStatus']

            if status == 'COMPLETED':
                transcript_url = result['TranscriptionJob']['Transcript']['TranscriptFileUri']
                with urllib.request.urlopen(transcript_url) as r:
                    data = json.loads(r.read().decode())

                # Build speaker-labeled transcript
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

        return respond(202, {'message': 'Still processing', 'jobName': job_name, 'status': 'in_progress'})

    if path == '/generate' and http_method == 'POST':
        transcript = body.get('transcript')
        nurse_id = body.get('nurseId', 'unknown')
        if not transcript:
            return respond(400, {'error': 'transcript is required'})

        prompt = f"""You are ChartBuddy, an expert clinical documentation assistant specializing in nursing assessments.

Your task is to convert the recorded nurse-patient conversation below into a professional SOAP note using standard nursing language and a systematic head-to-toe assessment format.

INSTRUCTIONS:
- Use formal nursing terminology (e.g., "patient denies", "patient reports", "within defined limits", "no acute distress")
- Organize the Objective section using head-to-toe body system order
- For any body system not mentioned in the conversation, write "Not assessed this encounter"
- Never fabricate clinical findings — only document what is explicitly stated
- Ignore greetings, small talk, and non-clinical exchanges
- Use approved nursing abbreviations where appropriate (e.g., BP, HR, RR, SpO2, c/o, WDL, NAD, A&Ox4)

OUTPUT FORMAT — use exactly these section headers:

SUBJECTIVE
Chief Complaint: [patient's stated reason for visit in their own words]
History of Present Illness: [onset, location, duration, character, aggravating/relieving factors, severity, radiation — only what is documented]
Current Medications: [list if mentioned, otherwise "Not reported"]
Allergies: [if mentioned, otherwise "Not reported"]
Review of Systems: [relevant positives and pertinent negatives by system]

OBJECTIVE
Vital Signs: [BP, HR, RR, Temp, SpO2, Pain scale — only values mentioned]
General: [overall appearance, level of distress, orientation]
Neurological: [LOC, orientation, behavior, speech]
HEENT: [head, eyes, ears, nose, throat findings]
Cardiovascular: [heart rate/rhythm, peripheral pulses, edema, capillary refill]
Respiratory: [breath sounds, work of breathing, oxygen requirements]
Gastrointestinal: [abdomen assessment, bowel sounds, nausea/vomiting/appetite]
Genitourinary: [urinary output, complaints — if discussed]
Musculoskeletal: [mobility, strength, gait, pain with movement]
Integumentary: [skin color, temperature, moisture, integrity, wounds/rashes]
Psychosocial: [mood, affect, support system, concerns expressed]

ASSESSMENT
[Numbered list of nursing diagnoses or active clinical concerns, stated in nursing problem format, e.g. "1. Acute pain related to... as evidenced by..."]

PLAN
[Numbered nursing interventions and follow-up actions. Include: patient education provided, referrals, pending orders or labs if mentioned, and next assessment plan]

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
        nurse_id = (event.get('queryStringParameters') or {}).get('nurseId', 'unknown')
        table = dynamodb.Table(NOTES_TABLE)
        response = table.query(
            KeyConditionExpression=boto3.dynamodb.conditions.Key('nurseId').eq(nurse_id)
        )
        return respond(200, {'notes': response.get('Items', []), 'count': response.get('Count', 0)})

    return respond(404, {'error': 'Route not found'})
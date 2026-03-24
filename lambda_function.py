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
            LanguageCode='en-US'
        )

        for _ in range(55):
            result = transcribe.get_transcription_job(TranscriptionJobName=job_name)
            status = result['TranscriptionJob']['TranscriptionJobStatus']
            if status == 'COMPLETED':
                transcript_url = result['TranscriptionJob']['Transcript']['TranscriptFileUri']
                with urllib.request.urlopen(transcript_url) as r:
                    data = json.loads(r.read().decode())
                transcript_text = data['results']['transcripts'][0]['transcript']
                try:
                    transcribe.delete_transcription_job(TranscriptionJobName=job_name)
                except:
                    pass
                return respond(200, {'transcript': transcript_text, 'nurseId': nurse_id, 'audioKey': audio_key, 'status': 'completed'})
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

        prompt = f"""You are a clinical documentation assistant for nurses.
Convert the following transcript of a nurse's verbal patient assessment into a structured SOAP note.
Use four clearly labeled sections: Subjective, Objective, Assessment, and Plan.
Be concise and use standard clinical language.
If information for a section is not present, write 'Not documented.'

Transcript: {transcript}"""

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

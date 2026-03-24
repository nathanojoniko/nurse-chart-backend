import json
import boto3
import uuid
import os
from datetime import datetime

# AWS Clients
s3_client = boto3.client('s3', region_name='us-east-1')
transcribe = boto3.client('transcribe', region_name='us-east-1')
bedrock = boto3.client('bedrock-runtime', region_name='us-east-1')
dynamodb = boto3.resource('dynamodb')

# Environment Variables from Lambda Configuration
AUDIO_BUCKET = os.environ.get('AUDIO_BUCKET', 'nurse-chart-audio-658150330788')
NOTES_TABLE = os.environ.get('NOTES_TABLE', 'nurse-chart-notes-dev')

def handler(event, context):
    path = event.get('path')
    http_method = event.get('httpMethod')
    
    # Safely parse incoming body
    try:
        body = json.loads(event.get('body') or '{}')
    except json.JSONDecodeError:
        return {"statusCode": 400, "body": json.dumps({"error": "Invalid JSON"})}

    # --- SPRINT 2: GET UPLOAD URL ---
    if path == '/presign' and http_method == 'POST':
        file_name = f"audio/{uuid.uuid4()}.m4a"
        url = s3_client.generate_presigned_post(
            Bucket=AUDIO_BUCKET,
            Key=file_name,
            ExpiresIn=3600
        )
        return {"statusCode": 200, "headers": {"Access-Control-Allow-Origin": "*"}, "body": json.dumps(url)}

    # --- SPRINT 2: START TRANSCRIPTION ---
    if path == '/transcribe' and http_method == 'POST':
        audio_key = body.get('audioKey')
        job_name = f"transcribe-{uuid.uuid4()}"
        
        transcribe.start_transcription_job(
            TranscriptionJobName=job_name,
            Media={'MediaFileUri': f"s3://{AUDIO_BUCKET}/{audio_key}"},
            IdentifyLanguage=True
        )
        return {"statusCode": 200, "headers": {"Access-Control-Allow-Origin": "*"}, "body": json.dumps({"jobName": job_name, "status": "IN_PROGRESS"})}

    # --- SPRINT 3: GENERATE SOAP NOTE (BEDROCK) ---
    if path == '/generate' and http_method == 'POST':
        transcript = body.get('transcript')
        nurse_id = body.get('nurseId')

        if not transcript or not nurse_id:
            return {"statusCode": 400, "body": json.dumps({"error": "Missing transcript or nurseId"})}

        prompt = (
            "You are a clinical documentation assistant. Convert the following transcript into a "
            "structured SOAP note (Subjective, Objective, Assessment, Plan). Be concise. "
            f"Transcript: {transcript}"
        )

        try:
            # Call Bedrock Nova Micro (Specific format for Nova)
            response = bedrock.invoke_model(
                modelId='amazon.nova-micro-v1:0',
                body=json.dumps({
                    "messages": [{"role": "user", "content": [{"text": prompt}]}],
                    "inferenceConfig": {"maxTokens": 1024}
                }),
                contentType='application/json'
            )
            
            response_body = json.loads(response['body'].read())
            
            # Extract text from Nova response
            if 'output' in response_body:
                note_text = response_body['output']['message']['content'][0]['text']
            else:
                note_text = "Error: Unexpected response format from Bedrock."

            # Save to DynamoDB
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
            
            return {
                "statusCode": 200, 
                "headers": {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"}, 
                "body": json.dumps(item)
            }

        except Exception as e:
            return {"statusCode": 500, "body": json.dumps({"error": str(e)})}

    # --- SPRINT 2: FETCH PREVIOUS NOTES ---
    if path == '/notes' and http_method == 'GET':
        nurse_id = event.get('queryStringParameters', {}).get('nurseId')
        table = dynamodb.Table(NOTES_TABLE)
        # Using scan for simplicity in Dev, query is better for Prod
        response = table.scan() 
        items = [i for i in response.get('Items', []) if i.get('nurseId') == nurse_id]
        return {"statusCode": 200, "headers": {"Access-Control-Allow-Origin": "*"}, "body": json.dumps(items)}

    return {"statusCode": 404, "body": json.dumps({"message": "Path not found"})}
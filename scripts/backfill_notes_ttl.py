#!/usr/bin/env python3
"""
One-off backfill: add a `ttl` attribute to every existing note so DynamoDB's
TTL sweep will eventually purge them.

Skips ORG_RECORD items. Uses a conditional update so items that already have
a ttl (e.g. notes written by /generate after the TTL rollout) are not touched.
Safe to rerun.

Run `--dry-run` first to preview. Requires AWS credentials with dynamodb:Scan
and dynamodb:UpdateItem on the target table.

    python3 scripts/backfill_notes_ttl.py --table nurse-chart-notes-dev --dry-run
    python3 scripts/backfill_notes_ttl.py --table nurse-chart-notes-dev
"""
import argparse
from datetime import datetime, timezone

import boto3
from botocore.exceptions import ClientError


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--table', default='nurse-chart-notes-dev')
    parser.add_argument('--region', default='us-east-1')
    parser.add_argument('--hours', type=int, default=24,
                        help='Hours from now until items expire (default: 24)')
    parser.add_argument('--dry-run', action='store_true',
                        help='Report what would change without writing')
    args = parser.parse_args()

    dynamodb = boto3.resource('dynamodb', region_name=args.region)
    table = dynamodb.Table(args.table)
    ttl_epoch = int(datetime.now(timezone.utc).timestamp()) + args.hours * 3600

    scanned = 0
    skipped_org = 0
    skipped_has_ttl = 0
    updated = 0

    scan_kwargs = {
        'ProjectionExpression': 'orgId, noteId, #t',
        'ExpressionAttributeNames': {'#t': 'ttl'},
    }

    while True:
        resp = table.scan(**scan_kwargs)
        for item in resp.get('Items', []):
            scanned += 1
            if item.get('noteId') == 'ORG_RECORD':
                skipped_org += 1
                continue
            if 'ttl' in item:
                skipped_has_ttl += 1
                continue

            if args.dry_run:
                print(f'[dry-run] would set ttl on orgId={item["orgId"]} noteId={item["noteId"]}')
                updated += 1
                continue

            try:
                table.update_item(
                    Key={'orgId': item['orgId'], 'noteId': item['noteId']},
                    UpdateExpression='SET #t = :v',
                    ConditionExpression='attribute_not_exists(#t)',
                    ExpressionAttributeNames={'#t': 'ttl'},
                    ExpressionAttributeValues={':v': ttl_epoch},
                )
                updated += 1
            except ClientError as e:
                if e.response['Error']['Code'] == 'ConditionalCheckFailedException':
                    skipped_has_ttl += 1
                else:
                    raise

        if 'LastEvaluatedKey' not in resp:
            break
        scan_kwargs['ExclusiveStartKey'] = resp['LastEvaluatedKey']

    print()
    print(f'Scanned:                    {scanned}')
    print(f'Skipped (ORG_RECORD):       {skipped_org}')
    print(f'Skipped (already had ttl):  {skipped_has_ttl}')
    print(f'{"Would update" if args.dry_run else "Updated":27}{updated}')
    print(f'TTL target:                 {datetime.fromtimestamp(ttl_epoch, timezone.utc).isoformat()}')


if __name__ == '__main__':
    main()

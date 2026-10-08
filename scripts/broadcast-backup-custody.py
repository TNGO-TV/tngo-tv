"""Offline verification of owner-captured broadcast objects; no network or delivery."""
import hashlib,importlib.util,json,re,tempfile
from pathlib import Path

class BroadcastCustodyError(RuntimeError):
    pass

def verify_broadcast_custody(tables,objects,source):
    def fail(code):raise BroadcastCustodyError('BROADCAST_'+code)
    spec=importlib.util.spec_from_file_location('capture_spool',Path(__file__).with_name('capture-broadcast-original.py'))
    capture=importlib.util.module_from_spec(spec);spec.loader.exec_module(capture)
    source=Path(source).resolve(strict=True)
    sessions=tables.get('broadcast_capture_sessions',[])
    receipts=tables.get('broadcast_capture_receipts',[])
    ids=[s.get('id') for s in sessions]
    if len(set(ids))!=len(ids) or any(r.get('session_id') not in ids for r in receipts):fail('SESSION_IDENTITY_INVALID')
    checked=[];gaps=[]
    for session in sessions:
        sid=session.get('id')
        context={'organizationId':session.get('organization_id'),'channelId':session.get('channel_id'),
            'eventId':session.get('event_id'),'eventVersion':session.get('source_event_version'),
            'providerInputId':session.get('provider_input_id'),'sourceSessionId':sid,
            'sourceKind':'encoder_ingress','container':session.get('container')}
        try:capture.context_checked(context)
        except capture.CaptureError:fail('SESSION_IDENTITY_INVALID')
        event=next((e for e in tables.get('broadcast_events',[]) if e.get('id')==session['event_id']),None)
        claim=next((c for c in tables.get('broadcast_operation_claims',[]) if c.get('id')==session.get('start_claim_id')),None)
        if (not event or event.get('organization_id')!=session['organization_id'] or event.get('channel_id')!=session['channel_id']
            or event.get('source_type')!='live_encoder' or not claim or claim.get('event_id')!=event['id']
            or claim.get('organization_id')!=session['organization_id'] or claim.get('action')!='start'
            or claim.get('created_by')!=session.get('initiated_by') or not session.get('initiated_by')
            or claim.get('idempotency_key')!=session.get('start_claim_key') or claim.get('request_sha256')!=session.get('start_claim_sha256')
            or claim.get('expected_event_version')!=session.get('start_claim_event_version')
            or capture.sha(capture.canonical(context))!=session.get('context_sha256')):fail('SESSION_BINDING_INVALID')
        rows=[r for r in receipts if r.get('session_id')==sid]
        if any(type(r.get('receipt_index')) is not int for r in rows):fail('RECEIPT_INDEX_INVALID')
        rows.sort(key=lambda r:r['receipt_index'])
        count=session.get('last_receipt_index')
        if type(count) is not int or not 0<=count<=65536 or len(rows)!=count or any(r['receipt_index']!=i+1 for i,r in enumerate(rows)):fail('RECEIPT_INDEX_INVALID')
        if not rows:
            if session.get('retained_bytes')!=0 or session.get('acknowledged_bytes')!=0 or session.get('next_segment')!=1 or session.get('receipt_head_sha256')!='0'*64 or session.get('status') not in ('reserved','interrupted'):fail('SESSION_TOTALS_INVALID')
            gaps.append({'session_id':sid,'event_id':event['id'],'reason':'capture_has_no_committed_receipts'})
            continue
        prefix='private/broadcast-originals/org_tngo/channel_tngo_originals/'+sid+'/'
        def read_object(relative,limit):
            item=objects.get(prefix+relative)
            if not item:fail('OBJECT_MISSING')
            meta=item.get('metadata',{});custom=meta.get('customMetadata',{});size=meta.get('size')
            if (meta.get('key')!=prefix+relative or type(size) is not int or not 1<=size<=limit
                or not isinstance(meta.get('version'),str) or not meta['version'] or not isinstance(meta.get('etag'),str) or not meta['etag']
                or not isinstance(custom,dict) or custom.get('sessionId')!=sid or custom.get('contextSha256')!=session['context_sha256']):fail('OBJECT_IDENTITY_INVALID')
            relative_file=item.get('file')
            if not isinstance(relative_file,str) or not relative_file or Path(relative_file).is_absolute() or '..' in Path(relative_file).parts:fail('OBJECT_PATH_INVALID')
            file=source
            for component in Path(relative_file).parts:
                file=file/component
                if file.is_symlink():fail('OBJECT_PATH_INVALID')
            try:
                if not file.resolve(strict=True).is_relative_to(source):fail('OBJECT_PATH_INVALID')
                data=capture.read_regular(file,limit)
            except (OSError,capture.CaptureError):fail('OBJECT_UNAVAILABLE')
            digest=capture.sha(data)
            if len(data)!=size or digest!=item.get('sha256') or digest!=custom.get('sha256'):fail('OBJECT_CHECKSUM_MISMATCH')
            return data
        # Rebuild only the database-committed prefix from captured remote objects.
        # Original encoder spool, mutable object listings and provider exports are unused.
        with tempfile.TemporaryDirectory(prefix='tngo-broadcast-restore-') as directory:
            restored=Path(directory);(restored/'segments').mkdir(mode=0o700)
            capture.new_file(restored/'context.json',capture.canonical(context)+b'\n')
            whole=hashlib.sha256();journal=[];journal_bytes=retained_bytes=acknowledged_bytes=segment_count=0
            for row in rows:
                encoded=read_object('receipts/%08d.json'%row['receipt_index'],8192)
                try:body=json.loads(encoded);stored=json.loads(row['body_json'])
                except (ValueError,TypeError,KeyError):fail('RECEIPT_INVALID')
                if (body!=stored or not isinstance(body,dict) or body.get('kind')!=row.get('kind')
                    or body.get('receiptSha256')!=row.get('receipt_sha256') or body.get('previousReceiptSha256')!=row.get('previous_sha256')):fail('RECEIPT_INVALID')
                journal_bytes+=len(encoded)
                if journal_bytes>32*1024*1024:fail('JOURNAL_LIMIT')
                journal.append(encoded)
                if body.get('kind')=='original_segment':
                    relative=body.get('file')
                    if not isinstance(relative,str) or not re.fullmatch(r'segments/[0-9]{8}\.bin',relative):fail('SEGMENT_PATH_INVALID')
                    segment=read_object(relative,1048576)
                    if len(segment)!=body.get('byteSize') or capture.sha(segment)!=body.get('sha256'):fail('SEGMENT_CHECKSUM_MISMATCH')
                    try:capture.new_file(restored/relative,segment)
                    except OSError:fail('SEGMENT_DUPLICATE')
                    whole.update(segment);retained_bytes+=len(segment);segment_count+=1
                if body.get('kind')=='forward_acknowledged':acknowledged_bytes=body.get('forwardedBytes')
                for field,expected in [('retained_bytes',retained_bytes),('acknowledged_bytes',acknowledged_bytes),('next_segment',segment_count+1)]:
                    if type(row.get(field)) is not int or row[field]!=expected:fail('RECEIPT_TOTALS_INVALID')
                expected_status='source_eof' if body.get('kind')=='source_eof' else 'interrupted' if row.get('mode')=='recovery' or body.get('kind')=='interrupted' else 'capturing'
                if row.get('mode') not in ('live','recovery') or row.get('result_status')!=expected_status:fail('RECEIPT_STATE_INVALID')
            capture.new_file(restored/'receipts.jsonl',b''.join(journal))
            try:verified=capture.verify_capture(restored,context)
            except capture.CaptureError:fail('RECEIPT_CHAIN_INVALID')
            last=rows[-1]
            for field,expected in [('retained_bytes',verified['retainedBytes']),('acknowledged_bytes',verified['forwardAcknowledgedBytes']),('next_segment',verified['segments']+1)]:
                if type(session.get(field)) is not int or session[field]!=expected or last.get(field)!=expected:fail('SESSION_TOTALS_INVALID')
            if session.get('receipt_head_sha256')!=verified['receiptHeadSha256']:fail('SESSION_TOTALS_INVALID')
            if (session.get('status') not in ('capturing','interrupted','source_eof')
                or (session['status']=='source_eof')!=(verified['state']=='source_eof')
                or (verified['state']=='interrupted' and session['status']!='interrupted')):fail('SESSION_STATE_INVALID')
            checked.append({'session_id':sid,'event_id':event['id'],'organization_id':session['organization_id'],
                'actor':session['initiated_by'],'byte_size':verified['retainedBytes'],'segments':verified['segments'],
                'restored_file_sha256':whole.hexdigest(),'receipt_head_sha256':verified['receiptHeadSha256'],
                'source_eof_observed':verified['sourceEofObserved'],'verification_scope':verified['verificationScope'],
                'source':'owner_captured_private_objects','provider_delivery_verified':False,'whole_event_coverage':False})
    for event in tables.get('broadcast_events',[]):
        if event.get('source_type')=='live_encoder':
            matched=[r for r in checked if r['event_id']==event['id']]
            gaps.append({'event_id':event['id'],'organization_id':event['organization_id'],'status':event['status'],
                'reason':'whole_event_capture_coverage_unverified' if matched else 'independent_live_capture_missing'})
    return checked,gaps

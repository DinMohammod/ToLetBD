import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, FileText, IdCard, ImagePlus, Lock, ScanFace } from 'lucide-react';
import { OWNERSHIP_DOC_LABELS, OWNERSHIP_DOC_TYPES } from '@pp/shared';
import { CameraCapture } from '@/components/trust/CameraCapture';
import { TierBadge } from '@/components/trust/TrustBadges';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState, Spinner } from '@/components/ui/feedback';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { ApiError, api } from '@/lib/api';
import { formatDate } from '@/lib/formatters';
import { msg, translateText } from '@/i18n';

const STATUS = {
  unverified: { label: msg('Not submitted'), variant: 'outline' },
  pending: { label: msg('Waiting for review'), variant: 'locked' },
  approved: { label: msg('Approved'), variant: 'free' },
  rejected: { label: msg('Rejected'), variant: 'danger' },
};

const errorText = (err) =>
  err instanceof ApiError && err.details?.length
    ? err.details.map((d) => d.message).join(' ')
    : err.message;

/** A preview URL for a chosen file, released when the file changes. */
function usePreview(file) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return undefined;
    }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

function PhotoSlot({ id, label, hint, icon: Icon, file, onChange, capture, children }) {
  const inputRef = useRef(null);
  const preview = usePreview(file);
  return (
    <div className="grid content-start gap-2 rounded-xl border bg-card p-3">
      <span className="flex items-center gap-2 text-sm font-medium">
        <Icon className="size-4 text-primary" aria-hidden /> {label}
      </span>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {preview ? (
        <img
          src={preview}
          alt={`${label} preview`}
          className="aspect-[4/3] w-full rounded-lg border bg-muted object-contain"
        />
      ) : (
        <div className="flex aspect-[4/3] items-center justify-center rounded-lg border border-dashed bg-muted/50 text-muted-foreground">
          <Icon className="size-8 opacity-50" aria-hidden />
        </div>
      )}
      {children}
      <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
        <ImagePlus aria-hidden /> {file ? msg('Change photo') : msg('Take or choose photo')}
      </Button>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture={capture}
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onChange(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}

function PartHeader({ icon: Icon, title, part }) {
  const s = STATUS[part.status] ?? STATUS.unverified;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
      <h3 className="flex items-center gap-2 font-semibold">
        <Icon className="size-4 text-primary" aria-hidden /> {title}
      </h3>
      <Badge variant={s.variant}>{s.label}</Badge>
    </div>
  );
}

function ReviewNote({ part }) {
  if (part.status === 'rejected')
    return (
      <Alert variant="destructive">
        {msg('Not approved')}
        {part.reviewNote ? `: ${part.reviewNote}` : '.'} {msg('Please send new photos.')}
      </Alert>
    );
  if (part.status === 'pending')
    return (
      <Alert variant="info">
        {msg('Sent on {date}. Our team usually checks within 1–2 working days.', {
          date: formatDate(part.submittedAt),
        })}
      </Alert>
    );
  if (part.status === 'approved')
    return <Alert variant="success">{msg('Approved. Thank you!')}</Alert>;
  return null;
}

function IdentityPart({ v, onSaved }) {
  const [files, setFiles] = useState({ nidFront: null, nidBack: null, selfie: null });
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState('');
  const canSubmit = v.identity.status === 'unverified' || v.identity.status === 'rejected';
  const set = (k) => (f) => setFiles((x) => ({ ...x, [k]: f }));

  const submit = useMutation({
    mutationFn: () => {
      const body = new FormData();
      Object.entries(files).forEach(([k, f]) => body.append(k, f));
      return api('/owner/verification/identity', { method: 'POST', body });
    },
    onSuccess: (res) => {
      setFiles({ nidFront: null, nidBack: null, selfie: null });
      onSaved(res.verification);
    },
    onError: (err) => setError(errorText(err)),
  });

  return (
    <section className="grid gap-4 rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
      <PartHeader
        icon={IdCard}
        title={msg('1. ID verification (NID + live selfie)')}
        part={v.identity}
      />
      <ReviewNote part={v.identity} />
      {canSubmit && (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError('');
            submit.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <PhotoSlot
              id="nid-front"
              label={msg('NID front')}
              hint={msg('All four corners visible, no glare.')}
              icon={IdCard}
              file={files.nidFront}
              onChange={set('nidFront')}
            />
            <PhotoSlot
              id="nid-back"
              label={msg('NID back')}
              icon={IdCard}
              file={files.nidBack}
              onChange={set('nidBack')}
            />
            <PhotoSlot
              id="selfie"
              label={msg('Live selfie')}
              icon={ScanFace}
              file={files.selfie}
              onChange={set('selfie')}
              capture="user"
            >
              <p className="rounded-lg bg-accent px-2.5 py-2 text-xs font-medium text-accent-foreground">
                {msg('In this selfie: {livenessPrompt}', {
                  livenessPrompt: translateText(v.livenessPrompt),
                })}
              </p>
              {camera ? (
                <CameraCapture
                  onCapture={(f) => {
                    set('selfie')(f);
                    setCamera(false);
                  }}
                  onCancel={() => setCamera(false)}
                />
              ) : (
                <Button type="button" size="sm" onClick={() => setCamera(true)}>
                  <Camera aria-hidden /> {msg('Use camera')}
                </Button>
              )}
            </PhotoSlot>
          </div>
          {error && <Alert variant="destructive">{error}</Alert>}
          <Button
            type="submit"
            className="justify-self-start"
            disabled={!files.nidFront || !files.nidBack || !files.selfie || submit.isPending}
          >
            {submit.isPending && <Spinner />} {msg('Send for review')}
          </Button>
        </form>
      )}
    </section>
  );
}

function OwnershipPart({ v, onSaved }) {
  const [file, setFile] = useState(null);
  const [docType, setDocType] = useState(OWNERSHIP_DOC_TYPES[0]);
  const [error, setError] = useState('');
  const canSubmit = v.ownership.status === 'unverified' || v.ownership.status === 'rejected';

  const submit = useMutation({
    mutationFn: () => {
      const body = new FormData();
      body.append('docType', docType);
      body.append('document', file);
      return api('/owner/verification/ownership', { method: 'POST', body });
    },
    onSuccess: (res) => {
      setFile(null);
      onSaved(res.verification);
    },
    onError: (err) => setError(errorText(err)),
  });

  return (
    <section className="grid gap-4 rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
      <PartHeader icon={FileText} title={msg('2. Property ownership proof')} part={v.ownership} />
      <ReviewNote part={v.ownership} />
      {canSubmit && (
        <form
          className="grid gap-4 sm:grid-cols-[1fr_16rem] sm:items-start"
          onSubmit={(e) => {
            e.preventDefault();
            setError('');
            submit.mutate();
          }}
        >
          <div className="grid gap-3">
            <div className="grid gap-2">
              <Label htmlFor="doc-type">{msg('Document')}</Label>
              <NativeSelect
                id="doc-type"
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
              >
                {OWNERSHIP_DOC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {msg(OWNERSHIP_DOC_LABELS[t])}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <p className="text-sm text-muted-foreground">
              {msg(
                'A recent bill or receipt (last 3 months) in your name, for the property you list. The name and address must be readable.',
              )}
            </p>
            {error && <Alert variant="destructive">{error}</Alert>}
            <Button
              type="submit"
              className="justify-self-start"
              disabled={!file || submit.isPending}
            >
              {submit.isPending && <Spinner />} {msg('Send for review')}
            </Button>
          </div>
          <PhotoSlot
            id="ownership-doc"
            label={msg(OWNERSHIP_DOC_LABELS[docType])}
            icon={FileText}
            file={file}
            onChange={setFile}
            capture="environment"
          />
        </form>
      )}
    </section>
  );
}

/** NID + selfie (ID Verified) and an ownership document (Fully Verified), reviewed by an admin. */
export function DocumentVerification() {
  const queryClient = useQueryClient();
  const {
    data: v,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['owner-verification'],
    queryFn: () => api('/owner/verification'),
    select: (d) => d.verification,
  });
  const onSaved = (verification) =>
    queryClient.setQueryData(['owner-verification'], { verification });

  if (isLoading) return <LoadingState />;
  if (error) return <Alert variant="destructive">{error.message}</Alert>;

  return (
    <div className="grid gap-4">
      <section className="grid gap-3 rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-1">
            <span className="text-xs text-muted-foreground">{msg('Your badge')}</span>
            <TierBadge tier={v.tier} />
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Lock className="size-3.5" aria-hidden />{' '}
            {msg('Documents are encrypted. Only admins can see them.')}
          </p>
        </div>
        <ol className="grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
          <li>
            <strong className="text-foreground">{msg('ID Verified:')}</strong>{' '}
            {msg('NID front, back and a live selfie approved.')}
          </li>
          <li>
            <strong className="text-foreground">{msg('Fully Verified:')}</strong>{' '}
            {msg('ID plus an electricity bill or holding tax receipt approved.')}
          </li>
        </ol>
      </section>
      <IdentityPart v={v} onSaved={onSaved} />
      <OwnershipPart v={v} onSaved={onSaved} />
    </div>
  );
}

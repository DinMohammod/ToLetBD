import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Paperclip, X } from 'lucide-react';
import { COMPLAINT_REASON_LABELS, COMPLAINT_REASON_VALUES } from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LoadingState } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { ComplaintAttachment } from '@/components/trust/ComplaintAttachment';
import { formatDate } from '@/lib/formatters';
import { msg } from '@/i18n';

const STATUS_BADGE = {
  open: 'danger',
  investigating: 'locked',
  resolved: 'free',
  dismissed: 'outline',
};

const STATUS_LABEL = {
  open: msg('Pending'),
  investigating: msg('In Review'),
  resolved: msg('Resolved'),
  dismissed: msg('Rejected'),
};

const ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;

export default function ComplaintsPage() {
  const queryClient = useQueryClient();
  const fileRef = useRef(null);
  const [reason, setReason] = useState('payment_issue');
  const [subject, setSubject] = useState('');
  const [details, setDetails] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const {
    data: items = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['my-complaints'],
    queryFn: () => api('/complaints/my'),
    select: (d) => d.items,
  });

  const submit = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append('reason', reason);
      form.append('subject', subject.trim());
      form.append('details', details.trim());
      if (attachment) form.append('attachment', attachment);
      return api('/complaints', { method: 'POST', body: form });
    },
    onSuccess: () => {
      setSubject('');
      setDetails('');
      setAttachment(null);
      if (fileRef.current) fileRef.current.value = '';
      setFeedback({
        ok: true,
        text: msg('Your complaint has been submitted. Our team will review it.'),
      });
      queryClient.invalidateQueries({ queryKey: ['my-complaints'] });
    },
    onError: (err) => setFeedback({ ok: false, text: err.details?.[0]?.message || err.message }),
  });

  const onPickFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ATTACHMENT_TYPES.includes(file.type)) {
      setFeedback({ ok: false, text: msg('Choose a JPG, PNG or WebP screenshot.') });
      e.target.value = '';
      return;
    }
    if (file.size > ATTACHMENT_MAX_BYTES) {
      setFeedback({ ok: false, text: msg('Attachment must be under 5 MB.') });
      e.target.value = '';
      return;
    }
    setFeedback(null);
    setAttachment(file);
  };

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{msg('Report / Complaint Box')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {msg(
            'Report a fake listing, payment issue, misbehavior or technical bug. Admins respond here.',
          )}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{msg('Submit a complaint')}</CardTitle>
          <CardDescription>{msg('Share the details and an optional screenshot.')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setFeedback(null);
              submit.mutate();
            }}
          >
            {feedback && (
              <Alert variant={feedback.ok ? 'success' : 'destructive'}>{feedback.text}</Alert>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="complaint-reason">{msg('Category')}</Label>
                <NativeSelect
                  id="complaint-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                >
                  {COMPLAINT_REASON_VALUES.map((r) => (
                    <option key={r} value={r}>
                      {msg(COMPLAINT_REASON_LABELS[r])}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="complaint-subject">{msg('Subject')}</Label>
                <Input
                  id="complaint-subject"
                  maxLength={120}
                  placeholder={msg('Short summary of the issue')}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="complaint-details">{msg('Description')}</Label>
              <Textarea
                id="complaint-details"
                rows={4}
                maxLength={1000}
                placeholder={msg('Describe what happened (at least 10 characters)')}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                required
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="complaint-attachment">{msg('Screenshot (optional)')}</Label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileRef}
                  id="complaint-attachment"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={onPickFile}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileRef.current?.click()}
                >
                  <Paperclip aria-hidden />{' '}
                  {attachment ? msg('Change image') : msg('Attach screenshot')}
                </Button>
                {attachment && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1 text-xs">
                    <span className="max-w-48 truncate">{attachment.name}</span>
                    <button
                      type="button"
                      aria-label={msg('Remove attachment')}
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setAttachment(null);
                        if (fileRef.current) fileRef.current.value = '';
                      }}
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{msg('JPG, PNG or WebP, max 5 MB.')}</p>
            </div>

            <div>
              <Button
                type="submit"
                disabled={
                  submit.isPending || subject.trim().length < 3 || details.trim().length < 10
                }
              >
                {submit.isPending ? msg('Submitting...') : msg('Submit complaint')}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">{msg('My submitted complaints')}</h2>
        {error && <Alert variant="destructive">{error.message}</Alert>}
        {isLoading && <LoadingState className="justify-start py-4" />}
        {!isLoading && !error && items.length === 0 && (
          <p className="rounded-2xl border border-dashed bg-card/60 p-6 text-center text-sm text-muted-foreground">
            {msg('You have not submitted any complaints yet.')}
          </p>
        )}
        {items.length > 0 && (
          <ul className="grid gap-3">
            {items.map((c) => (
              <li
                key={c.id}
                className="grid gap-2 rounded-2xl border bg-card p-4 text-sm shadow-soft"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {c.subject || c.listing?.title || msg('Complaint')}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {msg(COMPLAINT_REASON_LABELS[c.reason]) || c.reason} ·{' '}
                      {formatDate(c.createdAt)}
                      {c.listing && (
                        <>
                          {' · '}
                          <Link
                            to={`/listings/${c.listing.id}`}
                            className="text-primary hover:underline"
                          >
                            {msg('View listing')}
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                  <Badge variant={STATUS_BADGE[c.status] ?? 'outline'}>
                    {STATUS_LABEL[c.status] ?? c.status}
                  </Badge>
                </div>
                <p className="text-muted-foreground">{c.details}</p>
                {c.hasAttachment && (
                  <ComplaintAttachment
                    path={`/complaints/${c.id}/attachment`}
                    label={msg('Attachment')}
                    loadOnClick
                  />
                )}
                {c.resolutionNote && (
                  <p className="rounded-lg border bg-muted/30 p-2.5 text-xs">
                    <span className="font-semibold">{msg('Admin reply:')} </span>
                    {c.resolutionNote}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

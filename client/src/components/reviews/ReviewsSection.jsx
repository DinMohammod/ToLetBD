import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquareText, Star } from 'lucide-react';
import { REVIEW_TAGS, REVIEW_TAG_KEYS } from '@pp/shared';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState, Spinner } from '@/components/ui/feedback';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/auth/context';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/formatters';
import { msg } from '@/i18n';

function Stars({ value, className = 'size-4' }) {
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={msg('{value} out of 5 stars', { value })}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden
          className={cn(
            className,
            n <= Math.round(value) ? 'fill-warning text-warning' : 'text-muted-foreground/40',
          )}
        />
      ))}
    </span>
  );
}

function ReviewForm({ listingId, onDone }) {
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [tags, setTags] = useState([]);
  const [error, setError] = useState('');
  const mutation = useMutation({
    mutationFn: () =>
      api(`/listings/${listingId}/reviews`, { method: 'POST', body: { rating, comment, tags } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reviews', listingId] });
      onDone();
    },
    onError: (err) => setError(err.details?.[0]?.message || err.message),
  });
  const toggle = (key) =>
    setTags((t) => (t.includes(key) ? t.filter((k) => k !== key) : [...t, key].slice(0, 5)));

  return (
    <form
      className="grid gap-4 rounded-xl border bg-secondary/30 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError('');
        if (!rating) return setError(msg('Pick a star rating'));
        mutation.mutate();
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{msg('Your rating')}</legend>
        <div className="flex gap-1" role="radiogroup" aria-label={msg('Rating')}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} star${n > 1 ? 's' : ''}`}
              onClick={() => setRating(n)}
              className="rounded-md p-1 transition-transform hover:scale-110"
            >
              <Star
                aria-hidden
                className={cn(
                  'size-7',
                  n <= rating ? 'fill-warning text-warning' : 'text-muted-foreground/40',
                )}
              />
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-2">
        <Label htmlFor="review-comment">{msg('Your experience')}</Label>
        <Textarea
          id="review-comment"
          rows={3}
          maxLength={1000}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder={msg('e.g. Water supply was steady and the owner fixed things quickly.')}
        />
        <p className="text-xs text-muted-foreground">
          {msg("Don't include phone numbers or other contact details.")}
        </p>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{msg('Tags (optional, up to 5)')}</legend>
        <div className="flex flex-wrap gap-2">
          {REVIEW_TAG_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={tags.includes(key)}
              onClick={() => toggle(key)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                tags.includes(key)
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'bg-card text-muted-foreground hover:border-primary/40',
              )}
            >
              {REVIEW_TAGS[key]}
            </button>
          ))}
        </div>
      </fieldset>
      {error && <Alert variant="destructive">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          {msg('Cancel')}
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner />} {msg('Post review')}
        </Button>
      </div>
    </form>
  );
}

/** Average rating and reviews from renters who unlocked or visited the property. */
export function ReviewsSection({ listingId }) {
  const { user } = useAuth();
  const [writing, setWriting] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['reviews', listingId, user?.id ?? 'guest'],
    queryFn: () => api(`/listings/${listingId}/reviews`),
  });

  return (
    <section
      aria-labelledby="reviews-title"
      className="grid gap-4 rounded-2xl border bg-card p-5 shadow-soft sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="grid gap-1">
          <h2 id="reviews-title" className="text-lg font-semibold">
            {msg('Tenant reviews')}
          </h2>
          {data?.count > 0 ? (
            <p className="flex items-center gap-2 text-sm">
              <span className="text-xl font-bold">{data.average.toFixed(1)}</span>
              <Stars value={data.average} />
              <span className="text-muted-foreground">
                ({data.count} {data.count === 1 ? 'review' : 'reviews'})
              </span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">{msg('No reviews yet.')}</p>
          )}
        </div>
        {data?.viewer?.canReview && !writing && (
          <Button variant="outline" size="sm" onClick={() => setWriting(true)}>
            <MessageSquareText aria-hidden /> {msg('Write a review')}
          </Button>
        )}
      </div>

      {isLoading && <LoadingState className="justify-start py-2" />}
      {writing && <ReviewForm listingId={listingId} onDone={() => setWriting(false)} />}
      {data?.viewer?.myReviewId && (
        <p className="text-sm text-muted-foreground">
          {msg('Thanks, your review is posted below.')}
        </p>
      )}
      {data && !data.viewer && data.count === 0 && (
        <p className="text-sm text-muted-foreground">
          {msg('Renters who unlock or visit this property can leave a review.')}
        </p>
      )}

      {data?.items.length > 0 && (
        <ul className="grid gap-3">
          {data.items.map((r) => (
            <li key={r.id} className="grid gap-2 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-medium">
                  {r.reviewer} <Stars value={r.rating} className="size-3.5" />
                </span>
                <time className="text-xs text-muted-foreground" dateTime={r.createdAt}>
                  {formatDate(r.createdAt)}
                </time>
              </div>
              <p className="text-sm leading-relaxed whitespace-pre-line text-foreground/90">
                {r.comment}
              </p>
              {r.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {r.tags.map((t) => (
                    <Badge key={t} variant="secondary">
                      {REVIEW_TAGS[t]}
                    </Badge>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

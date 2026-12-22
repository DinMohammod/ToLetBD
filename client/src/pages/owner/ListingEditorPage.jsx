import { useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Lock,
  Trash2,
} from 'lucide-react';
import {
  PHOTO_LIMITS,
  POSTER_TYPE_LABELS,
  POSTER_TYPE_VALUES,
  listingDraftSchema,
  listingPrivateSchema,
} from '@pp/shared';
import { NameplatePhoto } from '@/components/trust/NameplatePhoto';
import { useAuth } from '@/auth/context';
import { DynamicForm } from '@/components/forms/DynamicForm';
import { LocationPicker } from '@/components/listings/LocationPicker';
import { MapPicker } from '@/components/listings/MapPicker';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CheckboxField } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, api } from '@/lib/api';
import { useMyOwnerPlan } from '@/lib/ownerPlans';
import { priceUnitLabel, t } from '@/lib/catalog';
import {
  MISSING_LABELS,
  STATUS_BADGE,
  formatRent,
  placeName,
  statusLabel,
  useMyListing,
} from '@/lib/listings';
import { cn } from '@/lib/utils';
import { NotFoundPage } from '@/pages/StatusPages';
import { LoadingState } from '@/components/ui/feedback';
import { msg } from '@/i18n';

const STEPS = [
  { key: 'basics', label: msg('Basics') },
  { key: 'details', label: msg('Details') },
  { key: 'photos', label: msg('Photos') },
  { key: 'contact', label: msg('Contact'), locked: true },
  { key: 'review', label: msg('Send') },
];

const errorText = (err) =>
  err instanceof ApiError && err.details?.length
    ? err.details.map((d) => d.message).join(' ')
    : err.message;

/** Saves a change and puts the server's answer into the cache, so every step sees the new state. */
function useSave(id) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ path = '', method = 'PATCH', body }) =>
      api(`/owner/listings/${id}${path}`, { method, body }),
    onSuccess: (res) => {
      queryClient.setQueryData(['my-listing', id], res);
      queryClient.invalidateQueries({ queryKey: ['my-listings'] });
    },
  });
}

function Field({ id, label, error, hint, children }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ step 1: basics

const POSTER_HINTS = {
  owner: msg('You own this property.'),
  agent: msg('You manage or rent it out for the owner.'),
};

function BasicsStep({ listing, save, next }) {
  const { hasRole } = useAuth();
  const units = listing.subcategory.priceUnits ?? ['month'];
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    defaultValues: {
      title: listing.title,
      description: listing.description,
      rent: { amount: listing.rent?.amount ?? '', unit: listing.rent?.unit ?? units[0] },
      availableFrom: listing.availableFrom,
      locationKey: listing.locationKey,
      postedBy: listing.postedBy ?? (hasRole('agent') && !hasRole('owner') ? 'agent' : 'owner'),
    },
  });
  const [formError, setFormError] = useState('');

  const onSubmit = handleSubmit(async (v) => {
    setFormError('');
    const body = {
      ...(v.title.trim() && { title: v.title }),
      ...(v.description.trim() && { description: v.description }),
      ...(String(v.rent.amount).trim() && {
        rent: { amount: Number(v.rent.amount), unit: v.rent.unit },
      }),
      ...(v.availableFrom && { availableFrom: v.availableFrom }),
      ...(v.locationKey && { locationKey: v.locationKey }),
      ...(v.postedBy && { postedBy: v.postedBy }),
    };
    const parsed = listingDraftSchema.safeParse(body);
    if (!parsed.success) {
      parsed.error.issues.forEach((i) => setError(i.path.join('.'), { message: i.message }));
      return;
    }
    try {
      await save.mutateAsync({ body: parsed.data });
      next();
    } catch (err) {
      if (err instanceof ApiError && err.details?.length) {
        err.details.forEach((d) => setError(d.path, { message: d.message }));
      } else setFormError(err.message);
    }
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-5" noValidate>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">{msg('Posted by')}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {POSTER_TYPE_VALUES.map((value) => (
            <label
              key={value}
              className="flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-3 text-sm transition-colors has-[:checked]:border-primary has-[:checked]:bg-accent"
            >
              <input
                type="radio"
                value={value}
                className="mt-0.5 size-4 accent-[var(--primary)]"
                {...register('postedBy')}
              />
              <span className="grid gap-0.5">
                <span className="font-medium">{msg(POSTER_TYPE_LABELS[value])}</span>
                <span className="text-xs text-muted-foreground">{POSTER_HINTS[value]}</span>
              </span>
            </label>
          ))}
        </div>
        {errors.postedBy && <p className="text-sm text-destructive">{errors.postedBy.message}</p>}
        <p className="text-xs text-muted-foreground">
          {msg('Renters see this as a badge on your listing.')}
        </p>
      </fieldset>
      <Field
        id="title"
        label={msg('Title')}
        error={errors.title?.message}
        hint={msg('For example: Two bedroom family flat near Kandirpar')}
      >
        <Input id="title" maxLength={100} {...register('title')} />
      </Field>
      <Field
        id="description"
        label={msg('Description')}
        error={errors.description?.message}
        hint={msg(
          'Describe the place. Do not write phone numbers here: renters get them after unlocking.',
        )}
      >
        <Textarea id="description" rows={5} maxLength={3000} {...register('description')} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="rent"
          label={msg('Rent (taka)')}
          error={errors.rent?.amount?.message || errors.rent?.unit?.message}
        >
          <div className="flex gap-2">
            <Input id="rent" inputMode="numeric" placeholder="15000" {...register('rent.amount')} />
            <NativeSelect
              aria-label={msg('Rent is charged')}
              className="w-36 shrink-0"
              {...register('rent.unit')}
            >
              {units.map((u) => (
                <option key={u} value={u}>
                  {priceUnitLabel(u)}
                </option>
              ))}
            </NativeSelect>
          </div>
        </Field>
        <Field
          id="availableFrom"
          label={msg('Available from')}
          error={errors.availableFrom?.message}
        >
          <Input id="availableFrom" type="date" {...register('availableFrom')} />
        </Field>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">{msg('Area')}</legend>
        <Controller
          control={control}
          name="locationKey"
          render={({ field }) => (
            <LocationPicker
              value={field.value}
              onChange={field.onChange}
              error={errors.locationKey?.message}
            />
          )}
        />
        <p className="text-xs text-muted-foreground">
          {msg(
            'Renters see the area. The exact address is asked in the Contact step and stays locked.',
          )}
        </p>
      </fieldset>
      {formError && <Alert variant="destructive">{formError}</Alert>}
      <StepButtons saving={save.isPending} />
    </form>
  );
}

function StepButtons({ saving, label = 'Save and continue', onBack }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
      {onBack ? (
        <Button type="button" variant="ghost" onClick={onBack}>
          <ArrowLeft /> {msg('Back')}
        </Button>
      ) : (
        <span />
      )}
      <Button type="submit" disabled={saving}>
        {saving ? msg('Saving...') : label} {!saving && <ArrowRight />}
      </Button>
    </div>
  );
}

// ------------------------------------------------------------------ step 2: details

function DetailsStep({ listing, save, next, back }) {
  const [error, setError] = useState('');
  return (
    <div className="grid gap-4">
      {error && <Alert variant="destructive">{error}</Alert>}
      <DynamicForm
        fields={listing.fields}
        defaultValues={listing.details}
        submitLabel={save.isPending ? msg('Saving...') : msg('Save and continue')}
        onSubmit={async (details) => {
          setError('');
          try {
            await save.mutateAsync({ body: { details } });
            next();
          } catch (err) {
            setError(errorText(err));
          }
        }}
        footer={
          <Button type="button" variant="ghost" onClick={back}>
            <ArrowLeft /> {msg('Back')}
          </Button>
        }
      />
    </div>
  );
}

// ------------------------------------------------------------------ step 3: photos

function PhotosStep({ listing, save, next, back }) {
  const input = useRef(null);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const photos = listing.photos;
  // The owner's plan sets how many photos a listing may have (up to the overall ceiling).
  const { data: ownerPlan } = useMyOwnerPlan();
  const maxPhotos = Math.min(
    PHOTO_LIMITS.max,
    ownerPlan?.plan.maxImagesPerListing ?? PHOTO_LIMITS.max,
  );
  const room = maxPhotos - photos.length;

  async function upload(files) {
    setError('');
    const list = [...files].slice(0, room);
    for (const [i, file] of list.entries()) {
      if (file.size > PHOTO_LIMITS.maxBytes) {
        setError(msg('{name} is larger than 8 MB.', { name: file.name }));
        continue;
      }
      setProgress(msg('Uploading {value} of {length}...', { value: i + 1, length: list.length }));
      const body = new FormData();
      body.append('photo', file);
      try {
        await save.mutateAsync({ path: '/photos', method: 'POST', body });
      } catch (err) {
        setError(`${file.name}: ${errorText(err)}`);
      }
    }
    setProgress('');
    if (input.current) input.current.value = '';
  }

  const move = (i, dir) => {
    const ids = photos.map((p) => p.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    save.mutate(
      { path: '/photos/order', method: 'PUT', body: { ids } },
      { onError: (e) => setError(errorText(e)) },
    );
  };

  return (
    <div className="grid gap-5">
      <p className="text-sm text-muted-foreground">
        {msg(
          'Add at least {min} photo, up to {maxPhotos} on your plan. The first photo is the cover. Location data stored inside photos is removed when they are uploaded.',
          { min: PHOTO_LIMITS.min, maxPhotos },
        )}
      </p>
      {photos.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((p, i) => (
            <li key={p.id} className="overflow-hidden rounded-lg border bg-card">
              <div className="relative aspect-[4/3] bg-muted">
                <img
                  src={p.thumbUrl}
                  alt={msg('Photo {value}', { value: i + 1 })}
                  className="size-full object-cover"
                />
                {i === 0 && <Badge className="absolute top-2 left-2">{msg('Cover')}</Badge>}
              </div>
              <div className="flex items-center justify-between p-1">
                <div className="flex">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={msg('Move earlier')}
                    disabled={i === 0 || save.isPending}
                    onClick={() => move(i, -1)}
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={msg('Move later')}
                    disabled={i === photos.length - 1 || save.isPending}
                    onClick={() => move(i, 1)}
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={msg('Remove photo {value}', { value: i + 1 })}
                  disabled={save.isPending}
                  onClick={() =>
                    save.mutate(
                      { path: `/photos/${p.id}`, method: 'DELETE' },
                      { onError: (e) => setError(errorText(e)) },
                    )
                  }
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {room > 0 && (
        <label
          className={cn(
            'flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center hover:border-primary hover:bg-accent sm:p-8',
            progress && 'pointer-events-none opacity-60',
          )}
        >
          <ImagePlus className="size-8 text-primary" aria-hidden />
          <span className="font-medium">{progress || msg('Choose photos')}</span>
          <span className="text-xs text-muted-foreground">
            {msg('JPG, PNG or WebP, up to 8 MB each')}
          </span>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            onChange={(e) => upload(e.target.files)}
          />
        </label>
      )}
      {error && <Alert variant="destructive">{error}</Alert>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button type="button" variant="ghost" onClick={back}>
          <ArrowLeft /> {msg('Back')}
        </Button>
        <Button
          type="button"
          onClick={next}
          disabled={photos.length < PHOTO_LIMITS.min || Boolean(progress)}
        >
          {msg('Continue')} <ArrowRight />
        </Button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ step 4: locked contact information

function ContactStep({ listing, save, next, back }) {
  const { user } = useAuth();
  const saved = listing.private;
  const [phones, setPhones] = useState(
    saved?.phones ?? [
      { number: user?.contactPhone ?? user?.phone ?? '', whatsapp: false },
      { number: user?.whatsappPhone ?? '', whatsapp: true },
    ],
  );
  const [address, setAddress] = useState(saved?.address ?? '');
  const [geo, setGeo] = useState(saved?.geo ?? null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');

  const setPhone = (i, patch) =>
    setPhones(phones.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  async function submit(e) {
    e.preventDefault();
    setFormError('');
    const r = listingPrivateSchema.safeParse({ phones, address, geo: geo ?? undefined });
    if (!r.success) {
      const map = {};
      for (const i of r.error.issues) map[i.path.join('.')] ??= i.message;
      setErrors(map);
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync({ path: '/private', method: 'PUT', body: r.data });
      next();
    } catch (err) {
      setFormError(errorText(err));
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate>
      <Alert>
        <Lock className="mr-1 inline size-4" aria-hidden />
        {msg(
          'Everything on this step stays locked. Renters see it only after they pay to unlock this listing.',
        )}
      </Alert>
      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-medium">{msg('Two contact numbers')}</legend>
        {phones.map((p, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-start">
            <div className="grid gap-1">
              <Input
                aria-label={msg('Contact number {value}', { value: i + 1 })}
                inputMode="tel"
                placeholder="01XXXXXXXXX"
                value={p.number}
                aria-invalid={Boolean(errors[`phones.${i}.number`])}
                onChange={(e) => setPhone(i, { number: e.target.value })}
              />
              {errors[`phones.${i}.number`] && (
                <p className="text-sm text-destructive">{errors[`phones.${i}.number`]}</p>
              )}
            </div>
            <CheckboxField
              id={`wa-${i}`}
              label="WhatsApp"
              checked={p.whatsapp}
              onChange={(e) => setPhone(i, { whatsapp: e.target.checked })}
            />
          </div>
        ))}
        {errors.phones && <p className="text-sm text-destructive">{errors.phones}</p>}
      </fieldset>
      <Field
        id="address"
        label={msg('Exact address')}
        error={errors.address}
        hint={msg('House, road, block, area')}
      >
        <Textarea
          id="address"
          rows={2}
          maxLength={300}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </Field>
      <div className="grid gap-2">
        <span className="text-sm font-medium">{msg('Map location')}</span>
        <p className="text-xs text-muted-foreground">
          {msg('Tap the map where the property is. Drag the pin to adjust.')}
        </p>
        <MapPicker value={geo} onChange={setGeo} />
        {errors.geo || errors['geo.lat'] ? (
          <p className="text-sm text-destructive">{msg('Put the pin on the map')}</p>
        ) : geo ? (
          <p className="text-xs text-muted-foreground">
            {msg('Pin set:')} {geo.lat.toFixed(5)}, {geo.lng.toFixed(5)}
          </p>
        ) : null}
      </div>
      <NameplateField listing={listing} save={save} />
      {formError && <Alert variant="destructive">{formError}</Alert>}
      <StepButtons saving={save.isPending} onBack={back} />
    </form>
  );
}

/** House nameplate photo: optional, locked like the address, shown to renters after unlock. */
function NameplateField({ listing, save }) {
  const inputRef = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(fn) {
    setError('');
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }
  const upload = (file) =>
    run(() => {
      const body = new FormData();
      body.append('photo', file);
      return save.mutateAsync({ path: '/nameplate', method: 'PUT', body });
    });
  const remove = () => run(() => save.mutateAsync({ path: '/nameplate', method: 'DELETE' }));

  return (
    <div className="grid gap-2 rounded-xl border border-dashed p-4">
      <span className="text-sm font-medium">{msg('House nameplate photo (optional)')}</span>
      <p className="text-xs text-muted-foreground">
        {msg(
          'A clear photo of the house or building nameplate. It stays locked and is shown only to renters who unlock, so they can check they are at the right place.',
        )}
      </p>
      {!listing.hasPrivate ? (
        <p className="text-xs text-muted-foreground">
          {msg('Save the contact numbers and address first, then add the nameplate photo.')}
        </p>
      ) : (
        <>
          {listing.hasNameplate && (
            <NameplatePhoto
              listingId={listing.id}
              version={listing.revision}
              className="max-h-64 bg-muted"
            />
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              {listing.hasNameplate ? msg('Replace photo') : msg('Upload nameplate photo')}
            </Button>
            {listing.hasNameplate && (
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={remove}>
                {msg('Remove')}
              </Button>
            )}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            tabIndex={-1}
            aria-label={msg('Nameplate photo')}
            onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
          />
          {listing.status === 'published' && (
            <p className="text-xs text-muted-foreground">
              {msg('Changing it sends the listing back for a quick review.')}
            </p>
          )}
        </>
      )}
      {error && <Alert variant="destructive">{error}</Alert>}
    </div>
  );
}

// ------------------------------------------------------------------ step 5: review and send

function ReviewStep({ listing, save, back, goTo }) {
  const [problems, setProblems] = useState([]);
  const canSubmit = listing.status === 'draft' || listing.status === 'rejected';

  async function submit() {
    setProblems([]);
    try {
      await save.mutateAsync({ path: '/submit', method: 'POST' });
    } catch (err) {
      setProblems(
        err instanceof ApiError && err.details?.length
          ? err.details.map((d) => d.message)
          : [err.message],
      );
    }
  }

  return (
    <div className="grid gap-5">
      <dl className="grid gap-2 rounded-xl border p-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">{msg('Title')}</dt>
          <dd className="font-medium">{listing.title || '-'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{msg('Rent')}</dt>
          <dd className="font-medium">{formatRent(listing.rent)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{msg('Area')}</dt>
          <dd className="font-medium">{placeName(listing.location) || '-'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{msg('Photos')}</dt>
          <dd className="font-medium">{listing.photos.length}</dd>
        </div>
      </dl>

      {listing.missing.length > 0 && (
        <Alert variant="destructive">
          {msg('Still needed:')} {listing.missing.map((m) => MISSING_LABELS[m]).join(', ')}.
        </Alert>
      )}
      {problems.length > 0 && (
        <Alert variant="destructive">
          <ul className="list-disc pl-4">
            {problems.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </Alert>
      )}
      {listing.status === 'pending' && (
        <Alert variant="success" role="status">
          {msg('Sent for review. An admin will check it and it will go live once approved.')}
        </Alert>
      )}
      {listing.status === 'published' && (
        <Alert variant="success">
          {msg('This listing is live.')}
          <Link to={`/listings/${listing.id}`} className="underline">
            {msg('See it as renters do')}
          </Link>
        </Alert>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button type="button" variant="ghost" onClick={back}>
          <ArrowLeft /> {msg('Back')}
        </Button>
        {canSubmit ? (
          <Button type="button" onClick={submit} disabled={save.isPending}>
            {save.isPending ? msg('Sending...') : msg('Send for review')}
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={() => goTo('basics')}>
            {msg('Edit again')}
          </Button>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ page

export default function ListingEditorPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { data: listing, isLoading, error } = useMyListing(id);
  const save = useSave(id);

  if (isLoading) return <LoadingState />;
  if (error?.status === 404) return <NotFoundPage />;
  if (error) return <Alert variant="destructive">{error.message}</Alert>;
  if (listing.status === 'archived') {
    return (
      <Alert>
        {msg('This listing is hidden.')}
        <Link to="/owner/listings" className="underline">
          {msg('Show it again')}
        </Link>
        {msg('to edit it.')}
      </Alert>
    );
  }

  const stepKey = STEPS.some((s) => s.key === params.get('step')) ? params.get('step') : 'basics';
  const index = STEPS.findIndex((s) => s.key === stepKey);
  const goTo = (key) => {
    setParams({ step: key }, { replace: false });
    window.scrollTo({ top: 0 });
  };
  const next = () => goTo(STEPS[Math.min(index + 1, STEPS.length - 1)].key);
  const back = () => goTo(STEPS[Math.max(index - 1, 0)].key);
  const done = {
    basics: !listing.missing.includes('basics') && !listing.missing.includes('location'),
    details: Object.keys(listing.details).length > 0,
    photos: !listing.missing.includes('photos'),
    contact: !listing.missing.includes('contact'),
    review: listing.status !== 'draft' && listing.status !== 'rejected',
  };
  const stepProps = { listing, save, next, back, goTo };

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-5 sm:gap-6">
      <Link
        to="/owner/listings"
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> {msg('My listings')}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold sm:text-2xl">
            {listing.title || msg('New {t}', { t: t(listing.subcategory.name) })}
          </h1>
          <p className="text-sm text-muted-foreground">{t(listing.subcategory.name)}</p>
        </div>
        <Badge variant={STATUS_BADGE[listing.status]}>{statusLabel(listing.status)}</Badge>
      </div>

      {listing.status === 'rejected' && listing.rejectionReason && (
        <Alert variant="destructive">
          {msg('Admin asked for changes: {rejectionReason}', {
            rejectionReason: listing.rejectionReason,
          })}
        </Alert>
      )}
      {(listing.status === 'published' || listing.status === 'pending') && stepKey !== 'review' && (
        <Alert>
          {msg(
            'Saving a change sends this listing for review again. It stays hidden until an admin approves the change. To mark it rented, use “Is it still available?” on My listings instead.',
          )}
        </Alert>
      )}

      <nav aria-label={msg('Steps')} className="-mx-1 overflow-x-auto px-1">
        <ol className="flex min-w-max gap-1 sm:gap-2">
          {STEPS.map((s, i) => (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => goTo(s.key)}
                aria-current={s.key === stepKey ? 'step' : undefined}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap',
                  s.key === stepKey
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'hover:bg-accent',
                )}
              >
                <span
                  className={cn(
                    'flex size-5 items-center justify-center rounded-full text-xs',
                    s.key === stepKey
                      ? 'bg-primary-foreground/20'
                      : done[s.key]
                        ? 'bg-success text-white'
                        : 'bg-muted',
                  )}
                >
                  {done[s.key] && s.key !== stepKey ? <Check className="size-3" /> : i + 1}
                </span>
                {s.label}
                {s.locked && <Lock className="size-3" aria-label={msg('locked information')} />}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <section
        className="rounded-2xl border bg-card shadow-soft p-4 sm:p-6"
        aria-label={STEPS[index].label}
      >
        {/* key: each step starts from the saved state when it is opened */}
        {stepKey === 'basics' && <BasicsStep key={`b-${listing.revision}`} {...stepProps} />}
        {stepKey === 'details' && <DetailsStep key={`d-${listing.revision}`} {...stepProps} />}
        {stepKey === 'photos' && <PhotosStep {...stepProps} />}
        {stepKey === 'contact' && <ContactStep key={`c-${listing.revision}`} {...stepProps} />}
        {stepKey === 'review' && <ReviewStep {...stepProps} />}
      </section>
    </div>
  );
}

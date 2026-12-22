import { Alert } from '@/components/ui/alert';
import { formatCountdown } from './useCooldown';
import { msg } from '@/i18n';

/**
 * Shows how long the emailed code stays valid, and (local development only, when the server has no
 * email provider) the code itself.
 */
export function CodeStatus({ expiresIn, devCode }) {
  return (
    <>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {expiresIn > 0 ? (
          <>
            {msg('The code expires in')}
            <span className="font-medium text-foreground tabular-nums">
              {formatCountdown(expiresIn)}
            </span>
            .
          </>
        ) : (
          <span className="font-medium text-destructive">
            {msg('This code has expired. Please send a new one.')}
          </span>
        )}
      </p>
      {devCode && (
        <Alert>
          {msg('Development mode: no email provider is set up, so no email was sent. Your code is')}
          <span className="font-mono font-semibold tracking-widest">{devCode}</span>.
        </Alert>
      )}
    </>
  );
}

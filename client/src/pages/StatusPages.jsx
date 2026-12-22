import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

function StatusPage({ code, title, text }) {
  return (
    <div className="mx-auto grid max-w-md gap-3 py-16 text-center">
      <p className="text-sm font-medium text-primary">{code}</p>
      <h1 className="text-xl font-semibold sm:text-2xl">{title}</h1>
      <p className="text-muted-foreground">{text}</p>
      <Button asChild className="mx-auto mt-2">
        <Link to="/">Go to home page</Link>
      </Button>
    </div>
  );
}

export const NotFoundPage = () => (
  <StatusPage
    code="404"
    title="Page not found"
    text="The page you are looking for does not exist."
  />
);
export const ForbiddenPage = () => (
  <StatusPage
    code="403"
    title="No access"
    text="Your account does not have permission to open this page."
  />
);

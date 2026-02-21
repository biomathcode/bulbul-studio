import { auth } from '~/lib/auth';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

export interface SessionPayload {
  user: SessionUser;
  session: {
    id: string;
    userId: string;
    expiresAt: Date;
  };
}

export async function getUserSession(request: Request): Promise<SessionPayload | null> {
  const session = (await auth.api.getSession({ headers: request.headers })) as SessionPayload | null;
  return session;
}

export async function requireUserSession(request: Request): Promise<SessionPayload> {
  const session = await getUserSession(request);
  if (!session?.user?.id) {
    throw new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: {
        'content-type': 'application/json',
      },
    });
  }

  return session;
}

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { Notification } from '../src/modules/notifications/inbox.model.js';
import { createNotification } from '../src/modules/notifications/inbox.service.js';
import { makeApp, signUp } from './helpers.js';

const API = '/api/v1/notifications';
const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

const notify = (recipient, n) =>
  createNotification({
    recipient,
    type: 'visit_update',
    title: `Notice ${n}`,
    message: `Message ${n}`,
    link: '/dashboard#visits',
  });

describe('notification inbox', () => {
  it('needs a signed-in user', async () => {
    const app = makeApp();
    await request(app).get(API).expect(401);
    await request(app).get(`${API}/unread-count`).expect(401);
    await request(app).patch(`${API}/read-all`).expect(401);
  });

  it('lists only my own notifications, newest first and paginated, with the unread count', async () => {
    const app = makeApp();
    const me = await signUp(app, { phone: '01711111111' });
    const other = await signUp(app, { phone: '01722222222' });
    for (let i = 1; i <= 3; i += 1) await notify(me.user.id, i);
    await notify(other.user.id, 'theirs');

    const page1 = await auth(request(app).get(API).query({ limit: 2 }), me.token).expect(200);
    expect(page1.headers['cache-control']).toBe('no-store');
    expect(page1.body).toMatchObject({ page: 1, limit: 2, total: 3, unreadCount: 3 });
    expect(page1.body.items.map((n) => n.title)).toEqual(['Notice 3', 'Notice 2']);
    expect(page1.body.items[0]).toMatchObject({
      type: 'visit_update',
      message: 'Message 3',
      link: '/dashboard#visits',
      isRead: false,
    });
    expect(page1.body.items[0].recipient).toBeUndefined();
    const page2 = await auth(request(app).get(API).query({ page: 2, limit: 2 }), me.token).expect(
      200,
    );
    expect(page2.body.items.map((n) => n.title)).toEqual(['Notice 1']);
    expect(JSON.stringify([page1.body, page2.body])).not.toContain('theirs');

    await auth(request(app).get(API).query({ limit: 500 }), me.token).expect(400);
  });

  it("marks one or all as read, and never touches someone else's", async () => {
    const app = makeApp();
    const me = await signUp(app, { phone: '01711111111' });
    const other = await signUp(app, { phone: '01722222222' });
    const mine = await notify(me.user.id, 1);
    await notify(me.user.id, 2);
    const theirs = await notify(other.user.id, 'theirs');

    // Someone else's notification looks like it doesn't exist, and stays unread.
    await auth(request(app).patch(`${API}/${theirs.id}/read`), me.token).expect(404);
    await auth(request(app).patch(`${API}/not-an-id/read`), me.token).expect(400);
    expect((await Notification.findById(theirs.id)).isRead).toBe(false);

    const one = await auth(request(app).patch(`${API}/${mine.id}/read`), me.token).expect(200);
    expect(one.body.notification).toMatchObject({ id: mine.id, isRead: true });
    expect(one.body.unreadCount).toBe(1);
    const readAt = one.body.notification.readAt;
    // Marking it again keeps the first read time.
    const again = await auth(request(app).patch(`${API}/${mine.id}/read`), me.token).expect(200);
    expect(again.body.notification.readAt).toBe(readAt);

    const all = await auth(request(app).patch(`${API}/read-all`), me.token).expect(200);
    expect(all.body).toEqual({ updated: 1, unreadCount: 0 });
    const count = await auth(request(app).get(`${API}/unread-count`), me.token).expect(200);
    expect(count.body.unreadCount).toBe(0);
    // The other person's inbox is untouched.
    const theirCount = await auth(request(app).get(`${API}/unread-count`), other.token).expect(200);
    expect(theirCount.body.unreadCount).toBe(1);
  });

  it('keeps only in-app links and never fails the caller', async () => {
    const app = makeApp();
    const me = await signUp(app, { phone: '01711111111' });
    for (const link of ['https://evil.example', '//evil.example', 'javascript:alert(1)']) {
      const n = await createNotification({
        recipient: me.user.id,
        type: 'visit_update',
        title: 'x',
        link,
      });
      expect(n.link).toBeNull();
    }
    // A storage failure is swallowed: the request that triggered it still succeeds.
    const spy = vi.spyOn(Notification, 'create').mockRejectedValueOnce(new Error('db down'));
    await expect(notify(me.user.id, 'fails')).resolves.toBeNull();
    spy.mockRestore();
    // An unknown type is refused by the schema, also without throwing.
    await expect(
      createNotification({ recipient: me.user.id, type: 'nope', title: 'x' }),
    ).resolves.toBeNull();
  });
});

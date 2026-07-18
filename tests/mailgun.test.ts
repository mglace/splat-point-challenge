import { describe, expect, it, vi, afterEach } from 'vitest';
import { sendEmail, verifyMailgunSignature } from '../supabase/functions/_shared/mailgun.ts';

describe('verifyMailgunSignature', () => {
  const signingKey = 'test-signing-key';

  async function sign(timestamp: string, token: string): Promise<string> {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(signingKey),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + token));
    return Array.from(new Uint8Array(mac))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  it('accepts a correctly signed payload', async () => {
    const timestamp = '1721318400';
    const token = 'abc123';
    const signature = await sign(timestamp, token);
    const ok = await verifyMailgunSignature(signingKey, { timestamp, token, signature });
    expect(ok).toBe(true);
  });

  it('rejects a tampered signature', async () => {
    const timestamp = '1721318400';
    const token = 'abc123';
    const signature = await sign(timestamp, token);
    const tampered = signature.slice(0, -1) + (signature.at(-1) === 'a' ? 'b' : 'a');
    const ok = await verifyMailgunSignature(signingKey, { timestamp, token, signature: tampered });
    expect(ok).toBe(false);
  });

  it('rejects when the wrong key is used to sign', async () => {
    const timestamp = '1721318400';
    const token = 'abc123';
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode('wrong-key'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + token));
    const signature = Array.from(new Uint8Array(mac))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const ok = await verifyMailgunSignature(signingKey, { timestamp, token, signature });
    expect(ok).toBe(false);
  });
});

describe('sendEmail', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts form-encoded fields with basic auth to the Mailgun messages endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);

    await sendEmail({
      apiKey: 'key-123',
      domain: 'splats.example.com',
      from: 'Splat Points <noreply@splats.example.com>',
      to: 'jamie@example.com',
      subject: 'Test',
      text: 'Hello',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.mailgun.net/v3/splats.example.com/messages');
    expect(init.headers.Authorization).toBe(`Basic ${btoa('api:key-123')}`);
    const body = init.body as FormData;
    expect(body.get('to')).toBe('jamie@example.com');
    expect(body.get('subject')).toBe('Test');
  });

  it('attaches files as multipart parts', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);

    await sendEmail({
      apiKey: 'key-123',
      domain: 'splats.example.com',
      from: 'a@b.com',
      to: 'c@d.com',
      subject: 'QR',
      text: 'Here it is',
      attachments: [
        { filename: 'join-qr.png', content: new Uint8Array([1, 2, 3]), contentType: 'image/png' },
      ],
    });

    const [, init] = fetchMock.mock.calls[0];
    const body = init.body as FormData;
    const attachment = body.get('attachment') as File;
    expect(attachment.name).toBe('join-qr.png');
    expect(attachment.type).toBe('image/png');
  });

  it('throws with the response body when Mailgun rejects the send', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => 'bad key' })
    );

    await expect(
      sendEmail({
        apiKey: 'bad',
        domain: 'splats.example.com',
        from: 'a@b.com',
        to: 'c@d.com',
        subject: 's',
        text: 't',
      })
    ).rejects.toThrow(/Mailgun send failed \(401\): bad key/);
  });
});

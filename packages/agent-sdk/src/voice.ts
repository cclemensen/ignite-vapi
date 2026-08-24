import type { PageContext, VoiceSessionResponse } from '@ignite/agent-contract';
import Vapi from '@vapi-ai/web';
import { GatewayError } from './transport.js';

export type VoiceClient = Vapi;

export async function bootVoiceSession(options: {
  gatewayUrl: string;
  hostToken: string;
  product: string;
  context: PageContext;
  sessionId?: string;
}): Promise<VoiceSessionResponse & { vapi: VoiceClient }> {
  const url = `${options.gatewayUrl.replace(/\/$/, '')}/v1/voice/session`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${options.hostToken}`,
    },
    body: JSON.stringify({
      product: options.product,
      context: options.context,
      ...(options.sessionId ? { sessionId: options.sessionId } : {}),
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new GatewayError(
      response.status === 401
        ? 'Your session expired. Refresh the page and try again.'
        : response.status === 503
          ? 'Voice is not available right now. Try chat instead.'
          : `Gateway error (${response.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`,
      response.status,
    );
  }

  const body = (await response.json()) as VoiceSessionResponse;

  if (!body.vapiProxyUrl && !body.token) {
    throw new GatewayError('Voice boot did not return a Vapi token or proxy URL.');
  }

  const vapi = body.vapiProxyUrl
    ? new Vapi(options.hostToken, body.vapiProxyUrl)
    : new Vapi(body.token!);

  return { ...body, vapi };
}

export async function linkVoiceCall(options: {
  gatewayUrl: string;
  hostToken: string;
  product: string;
  sessionId: string;
  callId: string;
}): Promise<void> {
  const url = `${options.gatewayUrl.replace(/\/$/, '')}/v1/voice/link`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${options.hostToken}`,
    },
    body: JSON.stringify({
      product: options.product,
      sessionId: options.sessionId,
      callId: options.callId,
    }),
  });

  if (!response.ok) {
    throw new GatewayError(`Could not link voice call (${response.status})`, response.status);
  }
}

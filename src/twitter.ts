/**
 * Twitter API v2 helper — OAuth 1.0a signing for Workers
 */
import type { Env } from './types';

// HMAC-SHA1 signing for OAuth 1.0a
async function hmacSha1(key: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

function percentEncode(str: string): string {
  return encodeURIComponent(str)
    .replace(/!/g, '%21')
    .replace(/\*/g, '%2A')
    .replace(/'/g, '%27')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29');
}

function generateNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let nonce = '';
  for (let i = 0; i < 32; i++) {
    nonce += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return nonce;
}

async function buildOAuthHeader(
  method: string,
  url: string,
  params: Record<string, string>,
  env: Env
): Promise<string> {
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: env.TWITTER_API_KEY,
    oauth_nonce: generateNonce(),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: env.TWITTER_ACCESS_TOKEN,
    oauth_version: '1.0',
  };

  const allParams = { ...params, ...oauthParams };
  const sortedKeys = Object.keys(allParams).sort();
  const paramString = sortedKeys
    .map(k => `${percentEncode(k)}=${percentEncode(allParams[k])}`)
    .join('&');

  const baseString = `${method.toUpperCase()}&${percentEncode(url)}&${percentEncode(paramString)}`;
  const signingKey = `${percentEncode(env.TWITTER_API_SECRET)}&${percentEncode(env.TWITTER_ACCESS_SECRET)}`;
  const signature = await hmacSha1(signingKey, baseString);

  oauthParams['oauth_signature'] = signature;
  const header = Object.keys(oauthParams)
    .sort()
    .map(k => `${percentEncode(k)}="${percentEncode(oauthParams[k])}"`)
    .join(', ');

  return `OAuth ${header}`;
}

// ── Public API ────────────────────────────────────

/** Search recent tweets (Bearer token auth) */
export async function searchRecentTweets(
  env: Env,
  query: string,
  maxResults = 100
): Promise<any[]> {
  const url = new URL('https://api.twitter.com/2/tweets/search/recent');
  url.searchParams.set('query', query);
  url.searchParams.set('max_results', String(Math.min(maxResults, 100)));
  url.searchParams.set('tweet.fields', 'public_metrics,created_at');

  const resp = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${env.TWITTER_BEARER_TOKEN}` },
  });
  if (!resp.ok) throw new Error(`Twitter search failed: ${resp.status}`);
  const data = await resp.json() as any;
  return data.data || [];
}

/** Get user by username (Bearer token auth) */
export async function getUser(env: Env, username: string): Promise<{ id: string } | null> {
  const resp = await fetch(
    `https://api.twitter.com/2/users/by/username/${username}`,
    { headers: { Authorization: `Bearer ${env.TWITTER_BEARER_TOKEN}` } }
  );
  if (!resp.ok) return null;
  const data = await resp.json() as any;
  return data.data || null;
}

/** Get user's tweets (Bearer token auth) */
export async function getUserTweets(env: Env, userId: string, maxResults = 20): Promise<any[]> {
  const url = new URL(`https://api.twitter.com/2/users/${userId}/tweets`);
  url.searchParams.set('max_results', String(maxResults));
  url.searchParams.set('tweet.fields', 'public_metrics,created_at');
  url.searchParams.set('exclude', 'retweets,replies');

  const resp = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${env.TWITTER_BEARER_TOKEN}` },
  });
  if (!resp.ok) return [];
  const data = await resp.json() as any;
  return data.data || [];
}

/** Post a tweet (OAuth 1.0a auth) */
export async function createTweet(env: Env, text: string): Promise<string> {
  const url = 'https://api.twitter.com/2/tweets';
  const body = JSON.stringify({ text });

  const authHeader = await buildOAuthHeader('POST', url, {}, env);

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body,
  });
  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Tweet failed (${resp.status}): ${err}`);
  }
  const data = await resp.json() as any;
  return data.data.id;
}

/** Get tweet metrics (Bearer token auth) */
export async function getTweetMetrics(env: Env, tweetId: string): Promise<Record<string, number> | null> {
  const url = new URL(`https://api.twitter.com/2/tweets/${tweetId}`);
  url.searchParams.set('tweet.fields', 'public_metrics');

  const resp = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${env.TWITTER_BEARER_TOKEN}` },
  });
  if (!resp.ok) return null;
  const data = await resp.json() as any;
  return data.data?.public_metrics || null;
}

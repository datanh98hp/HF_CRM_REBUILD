import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it } from '@jest/globals';
import { createHmac } from 'node:crypto';
import { AccessTokenService } from './access-token.service.js';

describe('AccessTokenService', () => {
  it('rejects legacy customer actor tokens even when their signature is valid', () => {
    const secret = 'test-secret';
    const service = new AccessTokenService({
      value: {
        authAccessTokenSecret: secret,
        authAccessTokenTtlSeconds: 3_600,
      },
    } as never);
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const header = encode({ alg: 'HS256', typ: 'JWT' });
    const payload = encode({
      sub: 'legacy-customer-id',
      actorType: 'CUSTOMER',
      iat: 1,
      exp: Math.floor(Date.now() / 1000) + 3_600,
      iss: 'finance-crm',
      aud: 'finance-crm-api',
    });
    const body = `${header}.${payload}`;
    const signature = createHmac('sha256', secret).update(body).digest('base64url');

    expect(() => service.verify(`${body}.${signature}`)).toThrow(UnauthorizedException);
  });
});

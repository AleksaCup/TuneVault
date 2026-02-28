import { OpenIdConfiguration } from 'angular-auth-oidc-client';

export const authConfig: OpenIdConfiguration = {
  authority: 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_qXtTlKU3n',
  redirectUrl: window.location.origin,
  postLogoutRedirectUri: window.location.origin,

  clientId: '17b9t6bevc4trj0acc2tg1qegn',
  scope: 'openid email profile',
  responseType: 'code',

  silentRenew: true,
  useRefreshToken: true,

  secureRoutes: ['https://f0icjys2h3.execute-api.eu-central-1.amazonaws.com'],
};

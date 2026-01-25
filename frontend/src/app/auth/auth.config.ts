import { OpenIdConfiguration } from 'angular-auth-oidc-client';

export const authConfig: OpenIdConfiguration = {
  authority: 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_RimZ7R9xM',
  redirectUrl: window.location.origin,
  postLogoutRedirectUri: window.location.origin,

  clientId: '3tml3km6l68glkge4pglrarq6i',
  scope: 'openid email phone',
  responseType: 'code',

  silentRenew: true,
  useRefreshToken: true,

  // secureRoutes: ['https://95hz13wt48.execute-api.eu-central-1.amazonaws.com'],
};

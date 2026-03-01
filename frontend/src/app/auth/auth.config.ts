import { OpenIdConfiguration } from 'angular-auth-oidc-client';
import { environment } from '../../environments/environment';

export const authConfig: OpenIdConfiguration = {
  authority: environment.cognitoAuthority,
  redirectUrl: window.location.origin,
  postLogoutRedirectUri: window.location.origin,

  clientId: environment.cognitoClientId,
  scope: 'openid email profile',
  responseType: 'code',

  silentRenew: true,
  useRefreshToken: true,

  secureRoutes: [environment.apiUrl],
};

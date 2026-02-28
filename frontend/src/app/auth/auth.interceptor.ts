import { Injectable } from '@angular/core';
import {
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
} from '@angular/common/http';
import { Observable, isObservable } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { environment } from '../../environments/environment';

function normalizeToken(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  if (value && typeof value === 'object') {
    const tokenObject = value as Record<string, unknown>;

    if (typeof tokenObject['accessToken'] === 'string') {
      return tokenObject['accessToken'];
    }

    if (typeof tokenObject['idToken'] === 'string') {
      return tokenObject['idToken'];
    }
  }

  return '';
}

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  constructor(private oidc: OidcSecurityService) {}

  private attachBearer(
    req: HttpRequest<unknown>,
    token: string,
    next: HttpHandler
  ): Observable<HttpEvent<unknown>> {
    if (!token) {
      return next.handle(req);
    }

    return next.handle(
      req.clone({
        setHeaders: {
          Authorization: `Bearer ${token}`,
        },
      })
    );
  }

  intercept(
    req: HttpRequest<unknown>,
    next: HttpHandler
  ): Observable<HttpEvent<unknown>> {
    const isApiCall = req.url.startsWith(environment.apiUrl);
    if (!isApiCall) {
      return next.handle(req);
    }

    const isPublicAuthCall =
      req.url.startsWith(`${environment.apiUrl}/auth/signup`) ||
      req.url.startsWith(`${environment.apiUrl}/auth/confirm`) ||
      req.url.startsWith(`${environment.apiUrl}/auth/availability`);
    if (isPublicAuthCall) {
      return next.handle(req);
    }

    // Prefer ID token for API Gateway Cognito authorizers, then fallback to access token.
    // This avoids 401 cases where authorizer/token validation expects ID token claims (aud).
    const idTokenResult = this.oidc.getIdToken() as unknown;

    if (isObservable(idTokenResult)) {
      return idTokenResult.pipe(
        map((token) => normalizeToken(token)),
        switchMap((token) => {
          if (token) {
            return this.attachBearer(req, token, next);
          }

          const accessTokenResult = this.oidc.getAccessToken() as unknown;
          if (isObservable(accessTokenResult)) {
            return accessTokenResult.pipe(
              map((accessToken) => normalizeToken(accessToken)),
              switchMap((accessToken) =>
                this.attachBearer(req, accessToken, next)
              )
            );
          }

          return this.attachBearer(
            req,
            normalizeToken(accessTokenResult),
            next
          );
        })
      );
    }

    const idToken = normalizeToken(idTokenResult);
    if (idToken) {
      return this.attachBearer(req, idToken, next);
    }

    return this.attachBearer(
      req,
      normalizeToken(this.oidc.getAccessToken() as unknown),
      next
    );
  }
}

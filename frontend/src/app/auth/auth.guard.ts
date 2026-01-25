import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { map } from 'rxjs/operators';

export const authGuard: CanActivateFn = (): any => {
  const oidc = inject(OidcSecurityService);
  const router = inject(Router);

  return oidc.checkAuth().pipe(
    map(({ isAuthenticated }): boolean | UrlTree => {
      return isAuthenticated ? true : router.parseUrl('/login');
    })
  );
};

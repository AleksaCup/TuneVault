import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  protected readonly title = signal('frontend');

  constructor(private oidc: OidcSecurityService) {}

  ngOnInit(): void {
    this.oidc.checkAuth().subscribe(({ isAuthenticated }) => {
      console.log('ROOT checkAuth:', isAuthenticated);

      if (isAuthenticated) {
        window.history.replaceState(
          {},
          document.title,
          window.location.pathname
        );
      }
    });
  }
}

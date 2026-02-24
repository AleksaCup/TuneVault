import { Component, signal, OnInit } from '@angular/core';
import {Router, RouterOutlet} from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  templateUrl: './app.html',
})
export class App implements OnInit {
  protected readonly title = signal('frontend');

  constructor(private oidc: OidcSecurityService, private router:Router) {}

  ngOnInit(): void {
    this.oidc.checkAuth().subscribe(({ isAuthenticated }) => {
      console.log('ROOT checkAuth:', isAuthenticated);


      if (isAuthenticated) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }


    });



  }
}

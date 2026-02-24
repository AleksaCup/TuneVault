import { AsyncPipe, JsonPipe } from '@angular/common';
import {Component, OnInit} from '@angular/core';
import {Router, RouterLink} from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [AsyncPipe, JsonPipe, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home implements OnInit {

  constructor(public oidc: OidcSecurityService, private router: Router) { }

  ngOnInit(): void {
    //dodati proveru za ulogu
    this.router.navigate(['/admin-home-dashboard']);

  }
  login() {
    this.oidc.authorize();
  }

  logout() {
    this.oidc.logoffAndRevokeTokens();
  }
}

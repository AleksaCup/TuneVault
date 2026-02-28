import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './register.html',
  styleUrl: './register.css',
})
export class Register {
  firstName = '';
  lastName = '';
  birthdate = '';
  username = '';
  email = '';
  password = '';
  confirmPassword = '';

  confirmationCode = '';
  awaitingConfirmation = false;
  loading = false;
  error = '';
  success = '';

  constructor(
    private authService: AuthService,
    private router: Router
  ) {}

  async register(): Promise<void> {
    this.error = '';
    this.success = '';

    if (!this.firstName.trim() || !this.lastName.trim() || !this.birthdate.trim() ||
      !this.username.trim() || !this.email.trim() || !this.password) {
      this.error = 'Popuni sva obavezna polja.';
      return;
    }

    if (this.password !== this.confirmPassword) {
      this.error = 'Lozinke se ne poklapaju.';
      return;
    }

    this.loading = true;
    try {
      await this.authService.signUp({
        firstName: this.firstName,
        lastName: this.lastName,
        birthdate: this.birthdate,
        username: this.username,
        email: this.email,
        password: this.password,
      });

      this.awaitingConfirmation = true;
      this.success = 'Nalog je kreiran. Unesi kod koji si dobio na email.';
    } catch (e: unknown) {
      this.error = e instanceof Error ? e.message : 'Registracija nije uspela.';
    } finally {
      this.loading = false;
    }
  }

  async confirm(): Promise<void> {
    this.error = '';
    this.success = '';

    if (!this.confirmationCode.trim()) {
      this.error = 'Unesi confirmation kod.';
      return;
    }

    this.loading = true;
    try {
      await this.authService.confirmSignUp(this.username, this.confirmationCode);
      this.success = 'Registracija potvrđena. Sada se prijavi preko Login stranice.';
      await this.router.navigate(['/login']);
    } catch (e: unknown) {
      this.error = e instanceof Error ? e.message : 'Potvrda nije uspela.';
    } finally {
      this.loading = false;
    }
  }
}

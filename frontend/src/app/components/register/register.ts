import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { HttpErrorResponse } from '@angular/common/http';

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
  loading = false;
  error = '';

  constructor(
    private authService: AuthService,
    private router: Router
  ) {}

  private errorMessage(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      const apiMessage =
        typeof err.error?.message === 'string'
          ? err.error.message
          : typeof err.error === 'string'
            ? err.error
            : '';
      return apiMessage || err.message || 'Request failed.';
    }
    return err instanceof Error ? err.message : 'Request failed.';
  }

  async register(): Promise<void> {
    this.error = '';

    if (!this.firstName.trim() || !this.lastName.trim() || !this.birthdate.trim() ||
      !this.username.trim() || !this.email.trim() || !this.password) {
      this.error = 'Please fill in all required fields.';
      return;
    }

    if (this.password !== this.confirmPassword) {
      this.error = 'Passwords do not match.';
      return;
    }

    this.loading = true;
    try {
      const availability = await this.authService.checkSignUpAvailability(
        this.email,
        this.username
      );

      if (!availability.emailAvailable) {
        this.error = 'Email address already exists.';
        return;
      }

      if (!availability.usernameAvailable) {
        this.error = 'Username already exists.';
        return;
      }

      await this.authService.signUp({
        firstName: this.firstName,
        lastName: this.lastName,
        birthdate: this.birthdate,
        username: this.username,
        email: this.email,
        password: this.password,
      });

      await this.router.navigate(['/register/confirm'], {
        queryParams: { email: this.email.trim() },
      });
    } catch (e: unknown) {
      this.error = this.errorMessage(e);
    } finally {
      this.loading = false;
    }
  }
}

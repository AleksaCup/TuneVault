import { CommonModule } from '@angular/common';
import { Component, ElementRef, QueryList, ViewChildren } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../auth/auth.service';

@Component({
  selector: 'app-register-confirm',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './register-confirm.html',
  styleUrl: './register-confirm.css',
})
export class RegisterConfirm {
  email = '';
  digits: string[] = ['', '', '', '', '', ''];
  loading = false;
  error = '';

  @ViewChildren('codeInput') codeInputs!: QueryList<ElementRef<HTMLInputElement>>;

  constructor(
    private authService: AuthService,
    private router: Router,
    private route: ActivatedRoute
  ) {
    const emailFromQuery = this.route.snapshot.queryParamMap.get('email');
    this.email = (emailFromQuery ?? '').trim();
  }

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

  onInput(index: number, event: Event): void {
    const target = event.target as HTMLInputElement;
    const value = target.value.replace(/[^a-zA-Z0-9]/g, '').slice(-1);
    this.digits[index] = value;
    target.value = value;

    if (value && index < this.digits.length - 1) {
      this.focusInput(index + 1);
    }
  }

  onKeyDown(index: number, event: KeyboardEvent): void {
    if (event.key === 'Backspace' && !this.digits[index] && index > 0) {
      this.focusInput(index - 1);
    }

    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      this.focusInput(index - 1);
    }

    if (event.key === 'ArrowRight' && index < this.digits.length - 1) {
      event.preventDefault();
      this.focusInput(index + 1);
    }
  }

  onPaste(event: ClipboardEvent): void {
    const pasted = event.clipboardData?.getData('text') ?? '';
    const normalized = pasted.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6);
    if (!normalized) {
      return;
    }

    event.preventDefault();

    for (let i = 0; i < this.digits.length; i += 1) {
      this.digits[i] = normalized[i] ?? '';
    }

    const lastIndex = Math.min(normalized.length, this.digits.length) - 1;
    if (lastIndex >= 0) {
      this.focusInput(lastIndex);
    }
  }

  private focusInput(index: number): void {
    const input = this.codeInputs.get(index)?.nativeElement;
    input?.focus();
    input?.select();
  }

  async confirm(): Promise<void> {
    this.error = '';

    if (!this.email.trim()) {
      this.error = 'Nedostaje email. Vrati se na registraciju.';
      return;
    }

    const code = this.digits.join('').trim();
    if (code.length !== 6) {
      this.error = 'Unesi svih 6 karaktera koda.';
      return;
    }

    this.loading = true;
    try {
      await this.authService.confirmSignUp(this.email, code);
      await this.router.navigate(['/home']);
    } catch (e: unknown) {
      this.error = this.errorMessage(e);
    } finally {
      this.loading = false;
    }
  }
}

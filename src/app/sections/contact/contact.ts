import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ToastService } from '../../core/toast.service';
import { PROFILE } from '../../data/profile';
import { Icon } from '../../shared/icon/icon';
import { SectionHeading } from '../../shared/section-heading/section-heading';

type SubmitStatus = 'idle' | 'sending' | 'sent' | 'error';

/**
 * Error bodies the form can get back: field errors and messages from
 * /api/contact, or a hosting error such as Vercel's { error: { code, message } }.
 */
interface FormErrorBody {
  error?: unknown;
  errors?: { message?: unknown }[];
}

@Component({
  selector: 'app-contact',
  imports: [ReactiveFormsModule, Icon, SectionHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page" aria-labelledby="contact-title">
      <div class="container-page grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
        <!-- Left: pitch + direct channels -->
        <div class="flex flex-col">
          <app-section-heading
            [level]="1"
            eyebrow="Contact"
            title="Tell me what you're"
            accent="building or hiring for."
            lead="Recruiters: share the role and team. Clients: share the problem, the systems involved and your timeline. I reply within two business days."
            headingId="contact-title"
          />

          <div style="--d: 120ms" class="animate-rise mt-10 space-y-3">
            <div class="card flex items-center justify-between gap-3 p-4 pl-5">
              <div class="flex min-w-0 items-center gap-3">
                <app-icon name="mail" class="text-subtle" />
                <a [href]="'mailto:' + profile.email" class="truncate text-sm font-semibold hover:underline">{{
                  profile.email
                }}</a>
              </div>
              <button
                type="button"
                class="btn-secondary shrink-0 px-3.5 py-2 text-xs"
                (click)="copyEmail()"
                [attr.aria-label]="copied() ? 'Email copied' : 'Copy email address'"
              >
                @if (copied()) {
                  <app-icon name="check" [size]="14" class="text-emerald-500" /> Copied
                } @else {
                  <app-icon name="copy" [size]="14" /> Copy
                }
              </button>
            </div>
            <span class="sr-only" aria-live="polite">{{ copied() ? 'Email address copied to clipboard' : '' }}</span>

            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <a
                [href]="profile.linkedin"
                target="_blank"
                rel="noopener"
                class="card flex items-center justify-between p-4 pl-5 text-sm font-semibold transition-colors hover:border-line-strong"
              >
                <span class="flex items-center gap-3"><app-icon name="linkedin" /> LinkedIn</span>
                <app-icon name="arrow-up-right" [size]="16" class="text-subtle" />
              </a>
              <a
                [href]="profile.github"
                target="_blank"
                rel="noopener"
                class="card flex items-center justify-between p-4 pl-5 text-sm font-semibold transition-colors hover:border-line-strong"
              >
                <span class="flex items-center gap-3"><app-icon name="github" /> GitHub</span>
                <app-icon name="arrow-up-right" [size]="16" class="text-subtle" />
              </a>
              <a
                [href]="profile.x"
                target="_blank"
                rel="noopener"
                class="card flex items-center justify-between p-4 pl-5 text-sm font-semibold transition-colors hover:border-line-strong"
              >
                <span class="flex items-center gap-3"><app-icon name="x" /> X</span>
                <app-icon name="arrow-up-right" [size]="16" class="text-subtle" />
              </a>
            </div>
          </div>
        </div>

        <!-- Right: form -->
        <form style="--d: 200ms" class="animate-rise card p-6 sm:p-8" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="grid gap-5">
            <div>
              <label for="cf-name" class="text-sm font-semibold">Name</label>
              <input
                id="cf-name"
                type="text"
                class="field mt-2"
                formControlName="name"
                autocomplete="name"
                placeholder="Your name"
                [attr.aria-invalid]="showError('name')"
                [attr.aria-describedby]="showError('name') ? 'cf-name-err' : null"
              />
              @if (showError('name')) {
                <p id="cf-name-err" class="mt-1.5 text-xs text-red-500">Please enter your name.</p>
              }
            </div>

            <div>
              <label for="cf-email" class="text-sm font-semibold">Email</label>
              <input
                id="cf-email"
                type="email"
                class="field mt-2"
                formControlName="email"
                autocomplete="email"
                placeholder="you@company.com"
                [attr.aria-invalid]="showError('email')"
                [attr.aria-describedby]="showError('email') ? 'cf-email-err' : null"
              />
              @if (showError('email')) {
                <p id="cf-email-err" class="mt-1.5 text-xs text-red-500">Please enter a valid email address.</p>
              }
            </div>

            <div>
              <label for="cf-details" class="text-sm font-semibold">Project details</label>
              <textarea
                id="cf-details"
                rows="6"
                class="field mt-2 resize-y"
                formControlName="details"
                placeholder="What are you building, which systems or APIs are involved, and when do you need it?"
                [attr.aria-invalid]="showError('details')"
                [attr.aria-describedby]="showError('details') ? 'cf-details-err' : null"
              ></textarea>
              @if (showError('details')) {
                <p id="cf-details-err" class="mt-1.5 text-xs text-red-500">
                  Please write at least 20 characters.
                </p>
              }
            </div>

            <!-- Honeypot -->
            <div class="hidden" aria-hidden="true">
              <label for="cf-website">Website</label>
              <input id="cf-website" type="text" formControlName="website" tabindex="-1" autocomplete="off" />
            </div>

            <div class="flex flex-col-reverse items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
              <p class="min-h-5 text-sm text-subtle">I reply within two business days.</p>
              <button
                type="submit"
                class="btn-primary btn-lg w-full sm:w-auto"
                [disabled]="status() === 'sending'"
                [attr.aria-busy]="status() === 'sending'"
              >
                @if (status() === 'sending') {
                  <span
                    class="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                    aria-hidden="true"
                  ></span>
                  Sending…
                } @else {
                  Send Message <app-icon name="send" [size]="16" />
                }
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  `,
})
export class Contact {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(ToastService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private copyTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly profile = PROFILE;
  protected readonly status = signal<SubmitStatus>('idle');
  protected readonly copied = signal(false);

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    details: ['', [Validators.required, Validators.minLength(20)]],
    // Honeypot: hidden from people, often filled in by bots.
    website: [''],
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copyTimer));
  }

  protected showError(control: 'name' | 'email' | 'details'): boolean {
    const c = this.form.controls[control];
    return c.invalid && (c.touched || c.dirty);
  }

  protected submit(): void {
    if (this.status() === 'sending') return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('Please check the form', 'A few fields need your attention.');
      return;
    }
    const { name, email, details, website } = this.form.getRawValue();
    if (website) {
      // Bot filled the honeypot: pretend it worked, send nothing.
      this.onSent();
      return;
    }

    if (this.isBrowser && !navigator.onLine) {
      this.toast.error("You're offline", 'Reconnect to the internet and try again.');
      return;
    }

    this.status.set('sending');
    this.http
      .post(
        PROFILE.contactFormEndpoint,
        { name, email, message: details, website },
        { headers: { Accept: 'application/json' } },
      )
      .subscribe({
        next: () => this.onSent(),
        error: (err: HttpErrorResponse) => {
          this.status.set('error');
          this.toast.error(
            "Message couldn't be sent",
            this.errorMessage(err) ?? 'Please try again in a moment.',
          );
        },
      });
  }

  protected async copyEmail(): Promise<void> {
    if (!this.isBrowser) return;
    try {
      await navigator.clipboard.writeText(PROFILE.email);
      this.copied.set(true);
      this.toast.success('Email address copied');
      clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.copied.set(false), 2000);
    } catch {
      // Clipboard blocked (insecure context / permissions).
      this.toast.error("Couldn't copy", PROFILE.email);
    }
  }

  private onSent(): void {
    this.status.set('sent');
    this.form.reset();
    this.toast.success('Message sent!', "Thanks for reaching out — I'll get back to you soon.");
  }

  private errorMessage(err: HttpErrorResponse): string | undefined {
    if (err.status === 0) return 'Network error — check your connection and try again.';
    const body = err.error as FormErrorBody | null;
    const fieldErrors = Array.isArray(body?.errors)
      ? body.errors.map((e) => e?.message).filter((m): m is string => typeof m === 'string' && m !== '')
      : [];
    if (fieldErrors.length) return fieldErrors.join(' ');
    if (typeof body?.error === 'string' && body.error) return body.error;
    // Anything else (a hosting or server error): show a plain message, never raw data.
    return undefined;
  }
}

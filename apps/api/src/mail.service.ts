import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

/** Transactional email through Resend's HTTP API. Needs RESEND_API_KEY and MAIL_FROM. */
@Injectable()
export class MailService {
  private log = new Logger('Mail');

  get configured() { return !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM); }

  assertConfigured() {
    if (!this.configured) throw new ServiceUnavailableException('Email delivery is not configured on this server yet.');
  }

  async send(to: string, subject: string, link: string, intro: string) {
    this.assertConfigured();
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, text: `${intro}\n\n${link}\n` })
    });
    if (!response.ok) {
      this.log.error(`Resend rejected a message with status ${response.status}`);
      throw new ServiceUnavailableException('The email could not be sent. Try again later.');
    }
  }
}

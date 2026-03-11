import { TwilioClient } from "../integrations/twilio/TwilioClient";

export class TwilioMessagingService {
  private readonly twilioClient: TwilioClient;

  constructor(
    accountSid: string,
    authToken: string,
    private readonly whatsappFrom: string,
  ) {
    this.twilioClient = new TwilioClient(accountSid, authToken);
  }

  async send(to: string, body: string): Promise<{ sid: string }> {
    return this.twilioClient.sendWhatsAppMessage({
      from: this.whatsappFrom,
      to,
      body,
    });
  }
}

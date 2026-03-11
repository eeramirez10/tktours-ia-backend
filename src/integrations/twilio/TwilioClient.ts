import Twilio from "twilio";

export class TwilioClient {
  private client: ReturnType<typeof Twilio>;

  constructor(
    private readonly accountSid: string,
    private readonly authToken: string,
  ) {
    this.client = Twilio(accountSid, authToken);
  }

  async sendWhatsAppMessage(params: {
    from: string;
    to: string;
    body: string;
  }): Promise<{ sid: string }> {
    const message = await this.client.messages.create({
      from: params.from,
      to: params.to,
      body: params.body,
    });

    return { sid: message.sid };
  }
}

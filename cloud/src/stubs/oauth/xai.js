export class XaiService {
  async refreshAccessToken() {
    throw new Error("xAI OAuth refresh is not available in the Cloudflare Worker bundle");
  }
}

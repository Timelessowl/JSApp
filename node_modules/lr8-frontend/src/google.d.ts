// Minimal types for the Google Identity Services script (https://accounts.google.com/gsi/client).
declare namespace google.accounts.id {
  interface CredentialResponse {
    credential: string;
  }
  function initialize(config: {
    client_id: string;
    nonce?: string;
    callback: (response: CredentialResponse) => void;
  }): void;
  function renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
}

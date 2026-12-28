import { linkedInConfigured, LinkedInTokenServiceError, publishLinkedInDestination } from './linkedin-api';
import { invalidateLinkedInAccess, linkedInAccess } from './linkedin-connection';
import { ProviderConfigurationError, type OAuthProviderAdapter } from './provider-contract';

/** Uploading and processing must finish well inside the publishing job's 3 minutes. */
const mediaBudgetMs = 130_000;

export const linkedin: OAuthProviderAdapter = {
  kind: 'oauth',
  name: 'LinkedIn',
  textLimit: 3000,
  imageCaptionLimit: 3000,
  acceptsVideo: true,
  maxImages: 10,
  connectionHelp: 'Connect your LinkedIn profile and, when organization access is configured, Pages you administer.',
  configured: linkedInConfigured,
  async publish(_workspace, channel, _nonce, content, image, images) {
    const files = images ?? (image ? [image] : []);
    // A LinkedIn post holds either one video or a set of photos; the first file decides which.
    const media = files[0]?.type === 'video/mp4' ? files.slice(0, 1) : files.filter(({ type }) => type.startsWith('image/'));
    const deadline = Date.now() + mediaBudgetMs;
    try {
      const credentials = await linkedInAccess(channel.id, channel.workspaceId);
      if (!credentials) return { kind: 'failed', error: 'The LinkedIn authorization expired or was disconnected. Reconnect the profile.' };
      const result = await publishLinkedInDestination(channel.externalId, credentials.access, content, media, deadline);
      if (result.kind !== 'unauthorized') return result;

      const replacement = await linkedInAccess(channel.id, channel.workspaceId, credentials.snapshot);
      if (replacement) {
        const retry = await publishLinkedInDestination(channel.externalId, replacement.access, content, media, deadline);
        if (retry.kind !== 'unauthorized') return retry;
      }
      await invalidateLinkedInAccess(channel.id, replacement?.snapshot ?? credentials.snapshot);
      return { kind: 'failed', error: 'LinkedIn denied the authorization. Reconnect the profile.' };
    } catch (error) {
      if (error instanceof LinkedInTokenServiceError) return { kind: 'retry', delayMs: 60_000 };
      if (error instanceof ProviderConfigurationError) return { kind: 'failed', error: error.message };
      throw error;
    }
  },
};

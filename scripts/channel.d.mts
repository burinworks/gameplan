export type Channel = 'local' | 'pr' | 'test' | 'beta' | 'stable';
export interface Identity {
  name: string;
  identifier: string;
  binary: string;
}
export const FEED_BASE: string;
export function identity(channel: string): Identity;
export function isRelease(channel: string): boolean;
export function channelConfig(o: { channel: string; version: string; build: string; pubkey?: string }): {
  productName: string;
  mainBinaryName: string;
  identifier: string;
  version: string;
  bundle: { copyright: string; createUpdaterArtifacts: boolean; macOS: { bundleVersion: string } };
  plugins: { updater?: { pubkey: string; endpoints: string[] } };
};

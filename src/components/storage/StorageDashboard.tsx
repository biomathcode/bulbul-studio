import { useEffect, useMemo, useState } from 'react';

import type { StorageMode, StorageProvider } from '~/db/schema';

interface IntegrationSummary {
  id: string;
  provider: StorageProvider;
  status: 'active' | 'invalid' | 'disabled';
  config: Record<string, unknown>;
  hasSecrets: boolean;
  lastValidatedAt: string | null;
  updatedAt: string;
}

interface StorageDashboardProps {
  mode: StorageMode;
  activeProvider: StorageProvider | null;
  onActiveProviderChange: (provider: StorageProvider | null) => Promise<void> | void;
}

const PROVIDERS: StorageProvider[] = ['cloudinary', 'r2', 's3', 'azure'];

export function StorageDashboard({ mode, activeProvider, onActiveProviderChange }: StorageDashboardProps) {
  const [integrations, setIntegrations] = useState<IntegrationSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyProvider, setBusyProvider] = useState<StorageProvider | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [cloudinaryForm, setCloudinaryForm] = useState({ cloudName: '', apiKey: '', apiSecret: '', folder: '' });
  const [r2Form, setR2Form] = useState({
    accountId: '',
    bucket: '',
    accessKeyId: '',
    secretAccessKey: '',
    publicBaseUrl: '',
  });
  const [s3Form, setS3Form] = useState({
    region: '',
    bucket: '',
    accessKeyId: '',
    secretAccessKey: '',
    publicBaseUrl: '',
  });
  const [azureForm, setAzureForm] = useState({
    accountName: '',
    containerName: '',
    accountKey: '',
  });

  const integrationByProvider = useMemo(() => {
    return integrations.reduce<Record<string, IntegrationSummary>>((acc, integration) => {
      acc[integration.provider] = integration;
      return acc;
    }, {});
  }, [integrations]);

  const refreshIntegrations = async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/storage/integrations');
      if (!response.ok) {
        throw new Error(`Failed to load integrations (${response.status})`);
      }

      const data = (await response.json()) as { integrations: IntegrationSummary[] };
      setIntegrations(data.integrations ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshIntegrations();
  }, []);

  useEffect(() => {
    const cloudinary = integrationByProvider.cloudinary?.config ?? {};
    const r2 = integrationByProvider.r2?.config ?? {};
    const s3 = integrationByProvider.s3?.config ?? {};
    const azure = integrationByProvider.azure?.config ?? {};

    setCloudinaryForm((prev) => ({
      ...prev,
      cloudName: typeof cloudinary.cloudName === 'string' ? cloudinary.cloudName : prev.cloudName,
      folder: typeof cloudinary.folder === 'string' ? cloudinary.folder : prev.folder,
    }));

    setR2Form((prev) => ({
      ...prev,
      accountId: typeof r2.accountId === 'string' ? r2.accountId : prev.accountId,
      bucket: typeof r2.bucket === 'string' ? r2.bucket : prev.bucket,
      publicBaseUrl: typeof r2.publicBaseUrl === 'string' ? r2.publicBaseUrl : prev.publicBaseUrl,
    }));

    setS3Form((prev) => ({
      ...prev,
      region: typeof s3.region === 'string' ? s3.region : prev.region,
      bucket: typeof s3.bucket === 'string' ? s3.bucket : prev.bucket,
      publicBaseUrl: typeof s3.publicBaseUrl === 'string' ? s3.publicBaseUrl : prev.publicBaseUrl,
    }));

    setAzureForm((prev) => ({
      ...prev,
      accountName: typeof azure.accountName === 'string' ? azure.accountName : prev.accountName,
      containerName: typeof azure.containerName === 'string' ? azure.containerName : prev.containerName,
    }));
  }, [integrationByProvider]);

  const saveProvider = async (provider: StorageProvider, payload: Record<string, unknown>) => {
    setBusyProvider(provider);
    setMessage(null);
    setError(null);

    try {
      const response = await fetch(`/api/storage/integrations/${provider}`, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as {
        error?: string;
        validation?: { valid: boolean; message?: string };
      };

      if (!response.ok) {
        throw new Error(data.error || `Failed to save ${provider} integration`);
      }

      setMessage(
        data.validation?.valid
          ? `${provider} integration saved and validated.`
          : `${provider} integration saved, but validation failed: ${data.validation?.message || 'Unknown error'}`,
      );

      if (provider === 'cloudinary') {
        setCloudinaryForm((prev) => ({ ...prev, apiKey: '', apiSecret: '' }));
      }
      if (provider === 'r2') {
        setR2Form((prev) => ({ ...prev, accessKeyId: '', secretAccessKey: '' }));
      }
      if (provider === 's3') {
        setS3Form((prev) => ({ ...prev, accessKeyId: '', secretAccessKey: '' }));
      }
      if (provider === 'azure') {
        setAzureForm((prev) => ({ ...prev, accountKey: '' }));
      }

      await refreshIntegrations();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyProvider(null);
    }
  };

  const deleteProvider = async (provider: StorageProvider) => {
    setBusyProvider(provider);
    setMessage(null);
    setError(null);

    try {
      const response = await fetch(`/api/storage/integrations/${provider}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error || `Failed to disconnect ${provider}`);
      }

      setMessage(`${provider} integration disconnected.`);
      await refreshIntegrations();

      if (activeProvider === provider) {
        await onActiveProviderChange(null);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyProvider(null);
    }
  };

  const renderIntegrationStatus = (provider: StorageProvider) => {
    const integration = integrationByProvider[provider];

    if (!integration) {
      return <span className="text-xs text-muted-foreground">Not configured</span>;
    }

    const color = integration.status === 'active' ? 'text-emerald-600' : integration.status === 'invalid' ? 'text-destructive' : 'text-muted-foreground';
    return (
      <span className={`text-xs ${color}`}>
        {integration.status} {integration.lastValidatedAt ? `(${new Date(integration.lastValidatedAt).toLocaleString()})` : ''}
      </span>
    );
  };

  return (
    <section className="rounded-xl border border-border bg-card p-3 text-foreground">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div>
          <h3 className="text-sm font-semibold">Storage Dashboard</h3>
          <p className="text-xs text-muted-foreground">Configure cloud integrations. Credentials are encrypted and never revealed after save.</p>
        </div>

        {mode === 'cloud' ? (
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground" htmlFor="active-provider">
              Active provider
            </label>
            <select
              id="active-provider"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              value={activeProvider ?? ''}
              onChange={(event) => {
                const selected = event.target.value as StorageProvider;
                void onActiveProviderChange(selected || null);
              }}
            >
              <option value="">Select provider</option>
              {PROVIDERS.map((provider) => {
                const disabled = !integrationByProvider[provider] || integrationByProvider[provider].status !== 'active';
                return (
                  <option key={provider} value={provider} disabled={disabled}>
                    {provider}
                  </option>
                );
              })}
            </select>
          </div>
        ) : null}
      </div>

      {loading ? <p className="text-xs text-muted-foreground">Loading integrations...</p> : null}
      {message ? <p className="mb-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 p-2 text-xs text-emerald-700">{message}</p> : null}
      {error ? <p className="mb-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">{error}</p> : null}

      <div className="space-y-3">
        <article className="rounded-lg border border-border bg-background p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold">Cloudinary</h4>
            {renderIntegrationStatus('cloudinary')}
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <input
              value={cloudinaryForm.cloudName}
              onChange={(event) => setCloudinaryForm((prev) => ({ ...prev, cloudName: event.target.value }))}
              placeholder="Cloud name"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            />
            <input
              value={cloudinaryForm.folder}
              onChange={(event) => setCloudinaryForm((prev) => ({ ...prev, folder: event.target.value }))}
              placeholder="Folder (optional)"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            />
            <input
              value={cloudinaryForm.apiKey}
              onChange={(event) => setCloudinaryForm((prev) => ({ ...prev, apiKey: event.target.value }))}
              placeholder="API key"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            />
            <input
              value={cloudinaryForm.apiSecret}
              onChange={(event) => setCloudinaryForm((prev) => ({ ...prev, apiSecret: event.target.value }))}
              placeholder="API secret"
              type="password"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              className="rounded-md border border-input bg-background px-3 py-1 text-xs hover:bg-muted disabled:opacity-60"
              disabled={busyProvider === 'cloudinary'}
              onClick={() =>
                void saveProvider('cloudinary', {
                  cloudName: cloudinaryForm.cloudName,
                  apiKey: cloudinaryForm.apiKey,
                  apiSecret: cloudinaryForm.apiSecret,
                  folder: cloudinaryForm.folder || undefined,
                })
              }
            >
              {busyProvider === 'cloudinary' ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              className="rounded-md border border-input bg-background px-3 py-1 text-xs text-muted-foreground hover:bg-muted"
              disabled={busyProvider === 'cloudinary'}
              onClick={() => void deleteProvider('cloudinary')}
            >
              Disconnect
            </button>
          </div>
        </article>

        <article className="rounded-lg border border-border bg-background p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold">Cloudflare R2</h4>
            {renderIntegrationStatus('r2')}
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <input value={r2Form.accountId} onChange={(e) => setR2Form((p) => ({ ...p, accountId: e.target.value }))} placeholder="Account ID" className="h-8 rounded-md border border-input bg-background px-2 text-xs" />
            <input value={r2Form.bucket} onChange={(e) => setR2Form((p) => ({ ...p, bucket: e.target.value }))} placeholder="Bucket" className="h-8 rounded-md border border-input bg-background px-2 text-xs" />
            <input value={r2Form.accessKeyId} onChange={(e) => setR2Form((p) => ({ ...p, accessKeyId: e.target.value }))} placeholder="Access key ID" className="h-8 rounded-md border border-input bg-background px-2 text-xs" />
            <input value={r2Form.secretAccessKey} onChange={(e) => setR2Form((p) => ({ ...p, secretAccessKey: e.target.value }))} placeholder="Secret access key" type="password" className="h-8 rounded-md border border-input bg-background px-2 text-xs" />
            <input value={r2Form.publicBaseUrl} onChange={(e) => setR2Form((p) => ({ ...p, publicBaseUrl: e.target.value }))} placeholder="Public base URL (optional)" className="h-8 rounded-md border border-input bg-background px-2 text-xs md:col-span-2" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              className="rounded-md border border-input bg-background px-3 py-1 text-xs hover:bg-muted disabled:opacity-60"
              disabled={busyProvider === 'r2'}
              onClick={() =>
                void saveProvider('r2', {
                  accountId: r2Form.accountId,
                  bucket: r2Form.bucket,
                  accessKeyId: r2Form.accessKeyId,
                  secretAccessKey: r2Form.secretAccessKey,
                  publicBaseUrl: r2Form.publicBaseUrl || undefined,
                })
              }
            >
              {busyProvider === 'r2' ? 'Saving...' : 'Save'}
            </button>
            <button type="button" className="rounded-md border border-input bg-background px-3 py-1 text-xs text-muted-foreground hover:bg-muted" disabled={busyProvider === 'r2'} onClick={() => void deleteProvider('r2')}>
              Disconnect
            </button>
          </div>
        </article>

        <article className="rounded-lg border border-border bg-background p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold">AWS S3</h4>
            {renderIntegrationStatus('s3')}
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <input value={s3Form.region} onChange={(e) => setS3Form((p) => ({ ...p, region: e.target.value }))} placeholder="Region" className="h-8 rounded-md border border-input bg-background px-2 text-xs" />
            <input value={s3Form.bucket} onChange={(e) => setS3Form((p) => ({ ...p, bucket: e.target.value }))} placeholder="Bucket" className="h-8 rounded-md border border-input bg-background px-2 text-xs" />
            <input value={s3Form.accessKeyId} onChange={(e) => setS3Form((p) => ({ ...p, accessKeyId: e.target.value }))} placeholder="Access key ID" className="h-8 rounded-md border border-input bg-background px-2 text-xs" />
            <input value={s3Form.secretAccessKey} onChange={(e) => setS3Form((p) => ({ ...p, secretAccessKey: e.target.value }))} placeholder="Secret access key" type="password" className="h-8 rounded-md border border-input bg-background px-2 text-xs" />
            <input value={s3Form.publicBaseUrl} onChange={(e) => setS3Form((p) => ({ ...p, publicBaseUrl: e.target.value }))} placeholder="Public base URL (optional)" className="h-8 rounded-md border border-input bg-background px-2 text-xs md:col-span-2" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              className="rounded-md border border-input bg-background px-3 py-1 text-xs hover:bg-muted disabled:opacity-60"
              disabled={busyProvider === 's3'}
              onClick={() =>
                void saveProvider('s3', {
                  region: s3Form.region,
                  bucket: s3Form.bucket,
                  accessKeyId: s3Form.accessKeyId,
                  secretAccessKey: s3Form.secretAccessKey,
                  publicBaseUrl: s3Form.publicBaseUrl || undefined,
                })
              }
            >
              {busyProvider === 's3' ? 'Saving...' : 'Save'}
            </button>
            <button type="button" className="rounded-md border border-input bg-background px-3 py-1 text-xs text-muted-foreground hover:bg-muted" disabled={busyProvider === 's3'} onClick={() => void deleteProvider('s3')}>
              Disconnect
            </button>
          </div>
        </article>

        <article className="rounded-lg border border-border bg-background p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold">Azure Blob</h4>
            {renderIntegrationStatus('azure')}
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <input value={azureForm.accountName} onChange={(e) => setAzureForm((p) => ({ ...p, accountName: e.target.value }))} placeholder="Account name" className="h-8 rounded-md border border-input bg-background px-2 text-xs" />
            <input value={azureForm.containerName} onChange={(e) => setAzureForm((p) => ({ ...p, containerName: e.target.value }))} placeholder="Container name" className="h-8 rounded-md border border-input bg-background px-2 text-xs" />
            <input value={azureForm.accountKey} onChange={(e) => setAzureForm((p) => ({ ...p, accountKey: e.target.value }))} placeholder="Account key" type="password" className="h-8 rounded-md border border-input bg-background px-2 text-xs md:col-span-2" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              className="rounded-md border border-input bg-background px-3 py-1 text-xs hover:bg-muted disabled:opacity-60"
              disabled={busyProvider === 'azure'}
              onClick={() =>
                void saveProvider('azure', {
                  accountName: azureForm.accountName,
                  containerName: azureForm.containerName,
                  accountKey: azureForm.accountKey,
                })
              }
            >
              {busyProvider === 'azure' ? 'Saving...' : 'Save'}
            </button>
            <button type="button" className="rounded-md border border-input bg-background px-3 py-1 text-xs text-muted-foreground hover:bg-muted" disabled={busyProvider === 'azure'} onClick={() => void deleteProvider('azure')}>
              Disconnect
            </button>
          </div>
        </article>
      </div>
    </section>
  );
}

export default StorageDashboard;

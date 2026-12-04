import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MidtransStatusData, signatureValid } from './midtrans.mapper';

export class MidtransApiError extends Error {
    constructor(
        message: string,
        public readonly httpStatus: number,
        public readonly body?: unknown,
    ) {
        super(message);
    }
}

export interface SnapTransactionRequest {
    transaction_details: { order_id: string; gross_amount: number };
    item_details: { id: string; price: number; quantity: number; name: string }[];
    customer_details?: { first_name?: string };
    callbacks?: { finish?: string };
}

export interface SnapTransactionResponse {
    token: string;
    redirect_url: string;
}

/**
 * Klien HTTP tipis untuk API Midtrans (Snap & Core API). SERVER KEY hanya dibaca dari environment
 * di backend dan dipakai untuk header Basic Auth; tidak pernah dikirim ke frontend.
 */
@Injectable()
export class MidtransClient {
    private readonly logger = new Logger(MidtransClient.name);

    constructor(private readonly config: ConfigService) { }

    private get serverKey(): string {
        return this.config.get<string>('MIDTRANS_SERVER_KEY') ?? '';
    }

    get clientKey(): string {
        return this.config.get<string>('MIDTRANS_CLIENT_KEY') ?? '';
    }

    get isProduction(): boolean {
        return String(this.config.get<string>('MIDTRANS_IS_PRODUCTION') ?? 'false').toLowerCase() === 'true';
    }

    /** True bila server key & client key terisi. */
    get isConfigured(): boolean {
        return Boolean(this.serverKey && this.clientKey);
    }

    get snapBaseUrl(): string {
        return this.isProduction ? 'https://app.midtrans.com' : 'https://app.sandbox.midtrans.com';
    }

    get apiBaseUrl(): string {
        return this.isProduction ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';
    }

    get snapJsUrl(): string {
        return `${this.snapBaseUrl}/snap/snap.js`;
    }

    verifySignature(data: Partial<MidtransStatusData>): boolean {
        return signatureValid(data, this.serverKey);
    }

    private authHeader(): string {
        return `Basic ${Buffer.from(`${this.serverKey}:`).toString('base64')}`;
    }

    private async request<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<T> {
        let response: Response;
        try {
            response = await fetch(url, {
                method,
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    Authorization: this.authHeader(),
                },
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: AbortSignal.timeout(15000),
            });
        } catch (error) {
            this.logger.error(`Midtrans tidak dapat dihubungi (${method} ${new URL(url).pathname}): ${(error as Error).message}`);
            throw new MidtransApiError('Midtrans tidak dapat dihubungi', 0);
        }

        let json: any = null;
        try {
            json = await response.json();
        } catch {
            json = null;
        }
        if (!response.ok) {
            // Jangan pernah mencatat header/otorisasi; cukup status & pesan error Midtrans.
            this.logger.error(
                `Midtrans menolak permintaan (${method} ${new URL(url).pathname}) HTTP ${response.status}: ${JSON.stringify(
                    json?.error_messages ?? json?.status_message ?? '',
                )}`,
            );
            throw new MidtransApiError('Permintaan ke Midtrans ditolak', response.status, json);
        }
        return json as T;
    }

    createSnapTransaction(body: SnapTransactionRequest): Promise<SnapTransactionResponse> {
        return this.request('POST', `${this.snapBaseUrl}/snap/v1/transactions`, body);
    }

    /** GET /v2/{order_id}/status — status transaksi (server-to-server). */
    getStatus(orderId: string): Promise<MidtransStatusData & { status_code?: string; status_message?: string }> {
        return this.request('GET', `${this.apiBaseUrl}/v2/${encodeURIComponent(orderId)}/status`);
    }

    /** POST /v2/{order_id}/cancel */
    cancel(orderId: string): Promise<unknown> {
        return this.request('POST', `${this.apiBaseUrl}/v2/${encodeURIComponent(orderId)}/cancel`, {});
    }
}

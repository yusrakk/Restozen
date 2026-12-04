import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { configureApp } from './app.setup';

describe('configureApp (CORS & pipa validasi)', () => {
    const asli = { cors: process.env.CORS_ORIGINS, proxy: process.env.TRUST_PROXY };
    let app: INestApplication;

    const buat = async (cors?: string) => {
        if (cors === undefined) delete process.env.CORS_ORIGINS;
        else process.env.CORS_ORIGINS = cors;
        const moduleRef = await Test.createTestingModule({ controllers: [AppController], providers: [AppService] }).compile();
        app = moduleRef.createNestApplication();
        configureApp(app);
        await app.init();
        return app;
    };

    afterEach(async () => {
        await app?.close();
    });
    afterAll(() => {
        if (asli.cors === undefined) delete process.env.CORS_ORIGINS;
        else process.env.CORS_ORIGINS = asli.cors;
        if (asli.proxy === undefined) delete process.env.TRUST_PROXY;
        else process.env.TRUST_PROXY = asli.proxy;
    });

    it('tanpa CORS_ORIGINS: perilaku lama dipertahankan (semua origin diizinkan)', async () => {
        const server = (await buat()).getHttpServer();
        const res = await request(server).get('/').set('Origin', 'https://apa-saja.test');
        expect(res.status).toBe(200);
        expect(res.headers['access-control-allow-origin']).toBe('*');
    });

    it('dengan CORS_ORIGINS: hanya origin yang terdaftar yang diizinkan', async () => {
        const server = (await buat('https://resto.test, https://admin.resto.test')).getHttpServer();
        const diizinkan = await request(server).get('/').set('Origin', 'https://admin.resto.test');
        expect(diizinkan.headers['access-control-allow-origin']).toBe('https://admin.resto.test');
        expect(diizinkan.headers['access-control-allow-credentials']).toBe('true');
        const ditolak = await request(server).get('/').set('Origin', 'https://jahat.test');
        expect(ditolak.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('preflight untuk header Idempotency-Key & ngrok-skip-browser-warning diterima', async () => {
        const server = (await buat('https://resto.test')).getHttpServer();
        const res = await request(server)
            .options('/pelanggan/pesanan')
            .set('Origin', 'https://resto.test')
            .set('Access-Control-Request-Method', 'POST')
            .set('Access-Control-Request-Headers', 'authorization,content-type,idempotency-key,ngrok-skip-browser-warning');
        expect(res.status).toBe(204);
        expect(res.headers['access-control-allow-headers']).toMatch(/idempotency-key/i);
        expect(res.headers['access-control-allow-headers']).toMatch(/ngrok-skip-browser-warning/i);
    });

    it('TRUST_PROXY diterapkan ke Express', async () => {
        process.env.TRUST_PROXY = '1';
        const instance = (await buat()).getHttpAdapter().getInstance();
        expect(instance.get('trust proxy')).toBe(1);
        delete process.env.TRUST_PROXY;
    });
});

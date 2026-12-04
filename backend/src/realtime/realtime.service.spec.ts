import { RealtimeService } from './realtime.service';

describe('RealtimeService', () => {
    const buatServer = () => {
        const emit = jest.fn();
        const to = jest.fn().mockReturnValue({ emit });
        return { server: { to } as any, to, emit };
    };

    it('tidak melempar error bila server WebSocket belum siap', () => {
        const service = new RealtimeService();
        expect(() => service.emitPesananBaru({ id: 'o1' })).not.toThrow();
    });

    it('mengirim ke room staf dan room pelanggan pemilik pesanan saja', () => {
        const service = new RealtimeService();
        const { server, to, emit } = buatServer();
        service.setServer(server);
        service.emitPesananDiperbarui({ id: 'o1', status: 'SELESAI', sumber: 'QR_PELANGGAN', mejaNomor: '5', pelangganId: 'p1', updatedAt: new Date() });
        expect(to.mock.calls.map((c) => c[0])).toEqual(['staf', 'pelanggan:p1']);
        expect(emit).toHaveBeenCalledTimes(2);
        const [event, payload] = emit.mock.calls[0];
        expect(event).toBe('pesanan:diperbarui');
        expect(payload).toMatchObject({ id: 'o1', status: 'SELESAI', mejaNomor: '5' });
        expect(Object.keys(payload)).not.toContain('pelangganId'); // ID pelanggan tidak ikut dipancarkan
    });

    it('pesanan Waiter (tanpa pelanggan) hanya ke staf', () => {
        const service = new RealtimeService();
        const { server, to } = buatServer();
        service.setServer(server);
        service.emitPesananBaru({ id: 'o2', status: 'DIBUAT', sumber: 'WAITER' });
        expect(to.mock.calls.map((c) => c[0])).toEqual(['staf']);
    });

    it('event pembayaran memuat pesananId & status transaksi', () => {
        const service = new RealtimeService();
        const { server, emit } = buatServer();
        service.setServer(server);
        service.emitPembayaranDiperbarui({ pesananId: 'o1', statusTransaksi: 'BERHASIL', pelangganId: 'p1' });
        expect(emit.mock.calls[0][0]).toBe('pembayaran:diperbarui');
        expect(emit.mock.calls[0][1]).toMatchObject({ pesananId: 'o1', statusTransaksi: 'BERHASIL' });
    });

    it('kegagalan emit tidak mengganggu alur utama', () => {
        const service = new RealtimeService();
        service.setServer({ to: () => { throw new Error('boom'); } } as any);
        expect(() => service.emitPesananBaru({ id: 'o1' })).not.toThrow();
    });
});

import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Mewajibkan Bearer JWT yang valid (karyawan maupun pelanggan). */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') { }

/**
 * Pagar galat tingkat atas.
 *
 * Tanpa pagar ini, satu galat render membuat React melepas seluruh pohon dan
 * halaman menjadi kosong tanpa penjelasan. Pagar menampilkan pesan yang jujur,
 * menyebut bahwa data tidak diubah, dan menyediakan jalan muat ulang.
 */

import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Catat ke konsol agar dapat ditelusuri saat pengembangan.
    console.error('Galat render aplikasi:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="setup" role="alert">
        <div className="empty">
          <div className="empty__title">Aplikasi berhenti karena galat tak terduga</div>
          <div className="empty__body">
            Data yang sedang dipakai tidak diubah dan tidak ada berkas yang ditulis. Muat ulang
            halaman untuk mencoba lagi; bila galat berulang, buka konsol peramban untuk melihat
            rinciannya.
          </div>
          <div className="template-row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
              Muat ulang halaman
            </button>
          </div>
          <pre className="code-block" style={{ textAlign: 'left', maxWidth: 560 }}>
            {this.state.error.message}
          </pre>
        </div>
      </div>
    );
  }
}

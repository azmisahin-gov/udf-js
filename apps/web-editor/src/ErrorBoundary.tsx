import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Düzenlenebilir görünüm çökerse beyaz ekran yerine açıklayıcı bir panel gösterir.
 * Bazı UDF yapıları (bilinmeyen stil/hücre birleşimleri) modeli geçerli kılsa da
 * görünümü çökertebiliyor; kullanıcı belgesini kaybetmemeli.
 */
export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("UDF görünümü çöktü:", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash-panel" role="alert">
        <h2>Bu belge editörde görüntülenemedi</h2>
        <p>
          Dosya okundu ancak düzenlenebilir görünüm oluşturulamadı. Özgün UDF dosyanız değişmedi;
          belgeyi UYAP Editöründe açabilir veya yeniden deneyebilirsiniz.
        </p>
        <pre>{this.state.error.message}</pre>
        <div className="crash-actions">
          <button type="button" className="button button-primary" onClick={() => window.location.reload()}>
            Sayfayı yenile
          </button>
        </div>
      </div>
    );
  }
}

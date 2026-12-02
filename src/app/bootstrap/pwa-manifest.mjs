export function attachManifest(document,Blob,URL) {
      const manifest = {
        name: 'Crypto Analyst',
        short_name: 'Crypto Analyst',
        start_url: '.',
        display: 'standalone',
        background_color: '#0b0f17',
        theme_color: '#0b0f17'
      };
      const blob = new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' });
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = URL.createObjectURL(blob);
      document.head.appendChild(link);
    }

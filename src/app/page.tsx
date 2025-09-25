'use client';

import { useState, useEffect } from 'react';

interface SheetData {
  'Variant ID': string;
  SKU: string;
  '未処理在庫': string;
  '出荷可能在庫': string;
  'サイズ': string;
  'カラー': string;
  'ランク': string;
  '仕入れ先': string;
  'Shopify連携用在庫': string;
}

interface ShopifyVariant {
  id: number;
  sku: string;
  title: string;
  price: string;
  availableQuantity: number; // Shopifyから取得した在庫数
  sheetData?: {
    未処理在庫: string;
    出荷可能在庫: string;
    'サイズ': string;
    'カラー': string;
    'ランク': string;
    '仕入れ先': string;
    'Shopify連携用在庫': string;
  };
}

interface ShopifyProduct {
  id: number;
  title: string;
  variants: ShopifyVariant[];
}

export default function HomePage() {
  const [filteredProducts, setFilteredProducts] = useState<ShopifyProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const sheetsRes = await fetch('/api/sheets');
        if (!sheetsRes.ok) throw new Error(`Google Sheet: HTTP error! status: ${sheetsRes.status}`);
        const sheetsJson = await sheetsRes.json();
        const sheetData: SheetData[] = sheetsJson.data;

        if (!sheetData || sheetData.length === 0) {
          throw new Error('No data found in Google Sheet.');
        }

        // Google SheetからVariant IDを抽出し、空のIDを除外してShopify APIに渡す
        const sheetIdsForShopify = sheetData
          .map(item => String(item['Variant ID'] || '').trim())
          .filter(id => id !== '') // 空のIDを除外
          .join(',');

        let shopifyProducts: ShopifyProduct[] = [];

        if (sheetIdsForShopify) { // 有効なIDがある場合のみShopify APIを呼び出す
          const shopifyRes = await fetch(`/api/shopify?ids=${sheetIdsForShopify}`); 
          if (!shopifyRes.ok) throw new Error(`Shopify: HTTP error! status: ${shopifyRes.status}`);
          const shopifyJson = await shopifyRes.json();
          
          // shopifyJson.products は /api/shopify/route.ts で整形されたもの
          shopifyProducts = shopifyJson.products;
        }

        if (!shopifyProducts || shopifyProducts.length === 0) {
          throw new Error('Failed to load products from Shopify or no matching products found.');
        }

        const sheetDataMap = new Map(sheetData.map(item => [String(item['Variant ID']).trim(), item]));

        const productsWithInventory = shopifyProducts
          .map(product => ({
            ...product,
            variants: product.variants.map(variant => {
              const matchingSheetData = sheetDataMap.get(String(variant.id).trim());
              return {
                ...variant,
                sheetData: matchingSheetData ? {
                  未処理在庫: matchingSheetData['未処理在庫'] || '0',
                  出荷可能在庫: matchingSheetData['出荷可能在庫'] || '0',
                  'サイズ': matchingSheetData['サイズ'] || 'N/A',
                  'カラー': matchingSheetData['カラー'] || 'N/A',
                  'ランク': matchingSheetData['ランク'] || 'N/A',
                  '仕入れ先': matchingSheetData['仕入れ先'] || 'N/A',
                  'Shopify連携用在庫': matchingSheetData['Shopify連携用在庫'] || 'N/A',
                } : undefined,
              };
            }),
          }))
          .filter(product => product.variants.some(v => v.sheetData));

        setFilteredProducts(productsWithInventory);

      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, []);

  if (loading) {
    return <div>データを読み込み中...</div>;
  }

  if (error) {
    return <div>データの読み込みに失敗しました: {error}</div>;
  }

  return (
    <div>
      <h1>在庫管理ダッシュボード</h1>
      
      <h2>管理対象商品 ({filteredProducts.length}件)</h2>
      {filteredProducts.length > 0 ? (
        <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #ccc' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #ccc', background: '#f0f0f0' }}>
              <th style={{ padding: '8px', textAlign: 'left', border: '1px solid #ccc' }}>商品名</th>
              <th style={{ padding: '8px', textAlign: 'left', border: '1px solid #ccc' }}>Variant ID</th>
              <th style={{ padding: '8px', textAlign: 'left', border: '1px solid #ccc' }}>SKU</th>
              <th style={{ padding: '8px', textAlign: 'left', border: '1px solid #ccc' }}>サイズ</th>
              <th style={{ padding: '8px', textAlign: 'left', border: '1px solid #ccc' }}>カラー</th>
              <th style={{ padding: '8px', textAlign: 'left', border: '1px solid #ccc' }}>ランク</th>
              <th style={{ padding: '8px', textAlign: 'left', border: '1px solid #ccc' }}>仕入れ先</th>
              <th style={{ padding: '8px', textAlign: 'right', border: '1px solid #ccc' }}>Shopify在庫</th>
              <th style={{ padding: '8px', textAlign: 'right', border: '1px solid #ccc' }}>未処理在庫</th>
              <th style={{ padding: '8px', textAlign: 'right', border: '1px solid #ccc' }}>Shopify連携用在庫</th>
            </tr>
          </thead>
          <tbody>
            {filteredProducts.map(product => (
              product.variants
                .filter(v => v.sheetData) // sheetDataがあるバリアントのみ表示
                .map((variant, index) => (
                  <tr key={variant.id} style={{ borderBottom: '1px solid #eee' }}>
                    {index === 0 && (
                      <td rowSpan={product.variants.filter(v => v.sheetData).length} style={{ padding: '8px', borderRight: '1px solid #ccc', verticalAlign: 'top' }}>
                        {product.title}
                      </td>
                    )}
                    <td style={{ padding: '8px', border: '1px solid #ccc' }}>{variant.id}</td>
                    <td style={{ padding: '8px', border: '1px solid #ccc' }}>{variant.sku || 'N/A'}</td>
                    <td style={{ padding: '8px', border: '1px solid #ccc' }}>{variant.sheetData?.['サイズ'] ?? 'N/A'}</td>
                    <td style={{ padding: '8px', border: '1px solid #ccc' }}>{variant.sheetData?.['カラー'] ?? 'N/A'}</td>
                    <td style={{ padding: '8px', border: '1px solid #ccc' }}>{variant.sheetData?.['ランク'] ?? 'N/A'}</td>
                    <td style={{ padding: '8px', border: '1px solid #ccc' }}>{variant.sheetData?.['仕入れ先'] ?? 'N/A'}</td>
                    <td style={{ padding: '8px', textAlign: 'right', border: '1px solid #ccc' }}>{variant.availableQuantity}</td>
                    <td style={{ padding: '8px', textAlign: 'right', border: '1px solid #ccc' }}>{variant.sheetData?.['未処理在庫'] ?? 'N/A'}</td>
                    <td style={{ padding: '8px', textAlign: 'right', border: '1px solid #ccc' }}>{variant.sheetData?.['Shopify連携用在庫'] ?? 'N/A'}</td>
                  </tr>
                ))
            ))}
          </tbody>
        </table>
      ) : (
        <p>管理対象の商品が見つかりません。</p>
      )}
    </div>
  );
}
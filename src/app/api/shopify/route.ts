import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const idsParam = searchParams.get('ids');

  const shopifyStoreDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const shopifyAdminApiAccessToken = process.env.SHOPIFY_ADMIN_API_TOKEN;

  if (!shopifyStoreDomain || !shopifyAdminApiAccessToken) {
    return NextResponse.json({ error: 'Shopify environment variables are not fully set.' }, { status: 500 });
  }

  const apiVersion = '2025-07'; // APIバージョンを更新
  const apiUrl = `https://${shopifyStoreDomain}/admin/api/${apiVersion}/graphql.json`;

  try {
    let products: any[] = [];

    if (idsParam) {
      const variantGids = idsParam.split(',').map(id => `gid://shopify/ProductVariant/${id.trim()}`);
      
      const query = `
        query ($ids: [ID!]!) {
          nodes(ids: $ids) {
            ... on ProductVariant {
              __typename
              id
              sku
              title
              price
              inventoryItem {
                id
                tracked
                inventoryLevels(first: 1) {
                  edges {
                    node {
                      id
                      quantities(names: ["available"]) {
                        quantity
                        name
                      }
                    }
                  }
                }
              }
              product {
                id
                title
              }
            }
          }
        }
      `;

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': shopifyAdminApiAccessToken,
        },
        body: JSON.stringify({
          query,
          variables: {
            ids: variantGids,
          },
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        console.error('Shopify API Error:', errorData);
        return NextResponse.json({ error: `Shopify API request failed with status ${response.status}`, details: errorData }, { status: response.status });
      }

      const responseData = await response.json();
      
      // エラーハンドリングを追加
      if (responseData.errors) {
        console.error('Shopify GraphQL Errors:', responseData.errors);
        return NextResponse.json({ error: 'Shopify GraphQL errors occurred.', details: responseData.errors }, { status: 500 });
      }

      if (!responseData.data || !responseData.data.nodes) {
        console.error('Shopify response missing data.nodes:', responseData);
        return NextResponse.json({ error: 'Shopify response format unexpected.', details: responseData }, { status: 500 });
      }

      const productVariants = responseData.data.nodes.filter((node: any) => node && typeof node === 'object' && node.__typename === 'ProductVariant');

      const productMap = new Map();

      productVariants.forEach((variant: any) => {
        const productId = variant.product.id.split('/').pop();
        const variantId = variant.id.split('/').pop();
        // quantities配列からavailableのquantityを取得
        const availableQuantity = variant.inventoryItem?.inventoryLevels?.edges[0]?.node?.quantities?.find((q: any) => q.name === 'available')?.quantity || 0;

        if (!productMap.has(productId)) {
          productMap.set(productId, {
            id: productId,
            title: variant.product.title,
            variants: [],
          });
        }
        productMap.get(productId).variants.push({
          id: variantId,
          sku: variant.sku,
          title: variant.title,
          price: variant.price,
          availableQuantity: availableQuantity,
          inventoryItemId: variant.inventoryItem?.id,
        });
      });

      products = Array.from(productMap.values());

    } else {
      // idsパラメータがない場合は、全商品を取得（ページネーション）
      let allProducts: any[] = [];
      let hasNextPage = true;
      let cursor = null;

      while (hasNextPage) {
        const query = `
          query ($cursor: String) {
            products(first: 250, after: $cursor) {
              edges {
                node {
                  id
                  title
                  variants(first: 250) {
                    edges {
                      node {
                        id
                        sku
                        title
                        price
                        inventoryItem {
                          id
                          tracked
                          inventoryLevels(first: 1) {
                            edges {
                              node {
                                id
                                quantities(names: ["available"]) {
                                  quantity
                                  name
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
              pageInfo {
                hasNextPage
                endCursor
              }
            }
          }
        `;

        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': shopifyAdminApiAccessToken,
          },
          body: JSON.stringify({
            query,
            variables: {
              cursor,
            },
          }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          console.error('Shopify API Error:', errorData);
          return NextResponse.json({ error: `Shopify API request failed with status ${response.status}`, details: errorData }, { status: response.status });
        }

        const responseData = await response.json();
        
        // エラーハンドリングを追加
        if (responseData.errors) {
          console.error('Shopify GraphQL Errors:', responseData.errors);
          return NextResponse.json({ error: 'Shopify GraphQL errors occurred.', details: responseData.errors }, { status: 500 });
        }

        if (!responseData.data || !responseData.data.products) {
          console.error('Shopify response missing data.products:', responseData);
          return NextResponse.json({ error: 'Shopify response format unexpected.', details: responseData }, { status: 500 });
        }

        const productsData = responseData.data.products;
        allProducts = allProducts.concat(productsData.edges.map((edge: any) => ({
          id: edge.node.id.split('/').pop(),
          title: edge.node.title,
          variants: edge.node.variants.edges.map((vEdge: any) => ({
            id: vEdge.node.id.split('/').pop(),
            sku: vEdge.node.sku,
            title: vEdge.node.title,
            price: vEdge.node.price,
            availableQuantity: vEdge.node.inventoryItem?.inventoryLevels?.edges[0]?.node?.quantities?.find((q: any) => q.name === 'available')?.quantity || 0, // quantities から取得
            inventoryItemId: vEdge.node.inventoryItem?.id,
          })),
        })));

        hasNextPage = productsData.pageInfo.hasNextPage;
        cursor = productsData.pageInfo.endCursor;
      }
      products = allProducts;
    }

    const jsonString = JSON.stringify({ products }, null, 2);
    return new Response(jsonString, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8'
      }
    });

  } catch (error) {
    console.error('Failed to fetch Shopify products:', error);
    return NextResponse.json({ error: 'Failed to fetch Shopify products', details: (error as Error).message }, { status: 500 });
  }
}
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  const { variantId, quantity, locationId } = await request.json();

  const shopifyStoreDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const shopifyAdminApiAccessToken = process.env.SHOPIFY_ADMIN_API_TOKEN;

  if (!shopifyStoreDomain || !shopifyAdminApiAccessToken) {
    return NextResponse.json({ error: 'Shopify environment variables are not fully set.' }, { status: 500 });
  }

  const apiVersion = '2025-07';
  const apiUrl = `https://${shopifyStoreDomain}/admin/api/${apiVersion}/graphql.json`;

  try {
    // まず、InventoryItem IDを取得するGraphQLクエリ
    const getInventoryItemIdQuery = `
      query ($variantId: ID!) {
        node(id: $variantId) {
          ... on ProductVariant {
            inventoryItem {
              id
            }
          }
        }
      }
    `;

    const inventoryItemResponse = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': shopifyAdminApiAccessToken,
      },
      body: JSON.stringify({
        query: getInventoryItemIdQuery,
        variables: {
          variantId: `gid://shopify/ProductVariant/${variantId}`,
        },
      }),
    });

    if (!inventoryItemResponse.ok) {
      const errorData = await inventoryItemResponse.json();
      console.error('Shopify API Error (getInventoryItemId):', errorData);
      return NextResponse.json({ error: `Shopify API request failed (getInventoryItemId) with status ${inventoryItemResponse.status}`, details: errorData }, { status: inventoryItemResponse.status });
    }

    const inventoryItemData = await inventoryItemResponse.json();
    if (inventoryItemData.errors) {
      console.error('Shopify GraphQL Errors (getInventoryItemId):', inventoryItemData.errors);
      return NextResponse.json({ error: 'Shopify GraphQL errors occurred (getInventoryItemId).', details: inventoryItemData.errors }, { status: 500 });
    }

    const inventoryItemId = inventoryItemData.data.node?.inventoryItem?.id;

    if (!inventoryItemId) {
      return NextResponse.json({ error: 'Inventory Item ID not found for the given variant.' }, { status: 404 });
    }

    // 次に、InventoryLevelを更新するGraphQLクエリ
    // locationIdは必須ですが、今回はデフォルトのロケーションを使用するため、クエリから除外します。
    // 実際の運用では、ShopifyのロケーションIDを取得して使用する必要があります。
    const inventoryAdjustQuery = `
      mutation inventoryAdjustQuantity($inventoryItemId: ID!, $locationId: ID!, $delta: Int!) {
        inventoryAdjustQuantity(
          input: {
            inventoryItemId: $inventoryItemId
            locationId: $locationId
            delta: $delta
          }
        ) {
          inventoryLevel {
            id
            quantities(names: ["available", "onHand"]) {
              name
              quantity
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    // ロケーションIDの取得（仮のロケーションIDを使用。実際にはShopifyから取得する）
    // ここでは、ShopifyストアのデフォルトロケーションIDを仮で設定します。
    // 実際のロケーションIDは、Shopify Admin APIのLocationクエリで取得できます。
    // 例: query { locations(first: 1) { edges { node { id name } } } }
    // または、環境変数として設定することも検討してください。
    const defaultLocationId = 'gid://shopify/Location/68389699762'; // ここを実際のロケーションIDに置き換える

    const adjustResponse = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': shopifyAdminApiAccessToken,
      },
      body: JSON.stringify({
        query: inventoryAdjustQuery,
        variables: {
          inventoryItemId: inventoryItemId,
          locationId: defaultLocationId,
          delta: quantity, // 数量の増減
        },
      }),
    });

    if (!adjustResponse.ok) {
      const errorData = await adjustResponse.json();
      console.error('Shopify API Error (inventoryAdjustQuantity):', errorData);
      return NextResponse.json({ error: `Shopify API request failed (inventoryAdjustQuantity) with status ${adjustResponse.status}`, details: errorData }, { status: adjustResponse.status });
    }

    const adjustData = await adjustResponse.json();
    if (adjustData.errors) {
      console.error('Shopify GraphQL Errors (inventoryAdjustQuantity):', adjustData.errors);
      return NextResponse.json({ error: 'Shopify GraphQL errors occurred (inventoryAdjustQuantity).', details: adjustData.errors }, { status: 500 });
    }

    if (adjustData.data.inventoryAdjustQuantity.userErrors.length > 0) {
      console.error('Shopify User Errors (inventoryAdjustQuantity):', adjustData.data.inventoryAdjustQuantity.userErrors);
      return NextResponse.json({ error: 'Shopify user errors occurred during inventory adjustment.', details: adjustData.data.inventoryAdjustQuantity.userErrors }, { status: 400 });
    }

    return NextResponse.json({ success: true, inventoryLevel: adjustData.data.inventoryAdjustQuantity.inventoryLevel });

  } catch (error) {
    console.error('Failed to update Shopify inventory:', error);
    return NextResponse.json({ error: 'Failed to update Shopify inventory.', details: (error as Error).message }, { status: 500 });
  }
}

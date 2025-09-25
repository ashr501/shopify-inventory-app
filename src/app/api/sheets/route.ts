import { google } from 'googleapis';
import { NextResponse } from 'next/server';

export async function GET() {
  try {
    // 認証情報を取得
    const auth = new google.auth.GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'], // 読み取り専用スコープ
    });

    const sheets = google.sheets({ version: 'v4', auth });

    // スプレッドシートIDと範囲を指定
    const spreadsheetId = '1Ulc-OU1BHCG03FChhGMmow5qytzuvxXkRDkPBCR513I'; // あなたのシートID
    const range = '商品マスタ!A1:Z100'; // 読み込みたい範囲（例: Sheet1のA1からZ100まで）

    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range,
    });

    const rows = response.data.values;

    if (!rows || rows.length < 2) {
      return NextResponse.json({ message: 'No data found or header row is missing.' }, { status: 404 });
    }

    const header = rows[0];
    const data = rows.slice(1).map(row => {
      const rowData: { [key: string]: any } = {};
      header.forEach((key, index) => {
        rowData[key] = row[index];
      });
      return rowData;
    });

    // 取得したデータをJSON形式で返す
    return NextResponse.json({ data });

  } catch (error) {
    console.error('Error reading from Google Sheet:', error);
    return NextResponse.json({ error: 'Failed to read from Google Sheet.' }, { status: 500 });
  }
}
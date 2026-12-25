import { pathToFileURL } from "node:url";
import { zohoCommands } from "./src/zoho/commands.js";

// 1. Get Zoho Access Token
async function getZohoAccessToken(env) {
  const params = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: env.ZOHO_CLIENT_ID,
    client_secret: env.ZOHO_CLIENT_SECRET,
    refresh_token: env.ZOHO_REFRESH_TOKEN
  });

  const res = await fetch("https://accounts.zoho.com/oauth/v2/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: params.toString()
  });

  if (!res.ok) {
    throw new Error(`Failed to refresh Zoho token: ${res.status}`);
  }

  const data = await res.json();
  return data.access_token;
}

// 2. Fetch Zoho Developer Choices
async function getZohoDeveloperChoices(env) {
  try {
    const accessToken = await getZohoAccessToken(env);
    const res = await fetch(
      "https://desk.zoho.com/api/v1/layouts/483929000000074011/fields/483929000060650088/value?fileType=CSV",
      {
        headers: {
          "Authorization": `Zoho-oauthtoken ${accessToken}`,
          "orgId": env.ZOHO_ORG_ID
        }
      }
    );

    if (!res.ok) {
      throw new Error(`Failed to fetch developer layout values: ${res.status}`);
    }

    const text = await res.text();
    const list = text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s && s !== "-None-");
    
    return list.map((devName) => ({
      name: devName,
      value: devName
    }));
  } catch (err) {
    console.error("Warning: Could not fetch Zoho developer choices dynamically, using fallback list.");
    return [
      { name: "Ake", value: "Ake" },
      { name: "Ohm", value: "Ohm" },
      { name: "Noon", value: "Noon" },
      { name: "PP", value: "PP" }
    ];
  }
}

export async function getCommands(env = process.env) {
const developerChoices = await getZohoDeveloperChoices(env);
return [
  ...zohoCommands,
  {
    name: "create",
    description: "📌 Create Jira task with type / priority",
    options: [
      {
        name: "title",
        description: "Task title",
        type: 3,
        required: true,
      },
      {
        name: "description",
        description: "Task description",
        type: 3,
        required: false,
      },
      {
        name: "storypoint",
        description: "Story Point (1-10)",
        type: 4,
        required: false,
        min_value: 1,
        max_value: 10,
      },
      {
        name: "issuetype",
        description: "Issue type",
        type: 3,
        required: false,
        choices: [
          { name: "Task", value: "Task" },
          { name: "Bug", value: "Bug" },
          { name: "Story", value: "Story" },
        ],
      },
      {
        name: "priority",
        description: "Priority level",
        type: 3,
        required: false,
        choices: [
          { name: "Low", value: "Low" },
          { name: "Medium", value: "Medium" },
          { name: "High", value: "High" },
          { name: "Highest", value: "Highest" },
        ],
      },
      {
        name: "sprint",
        description: "🏃 Select a sprint (empty for active)",
        type: 3,
        required: false,
        autocomplete: true,
      },
      {
        name: "zoho_ticket",
        description: "🎫 Reference ticket number from Zoho",
        type: 3,
        required: false,
      },

      {
        name: "image",
        description: "🖼️ Attach an image to the task",
        type: 11,
        required: false,
      },
      {
        name: "assignee",
        description: "👤 Jira email or Account ID",
        type: 3,
        required: false,
      },

      {
        name: "epic",
        description: "💎 Select an Epic",
        type: 3,
        required: false,
        autocomplete: true,
      },
      {
        name: "business_unit",
        description: "🏢 Customer name or business unit",
        type: 3,
        required: false,
      },
      {
        name: "customer_url",
        description: "🔗 Customer portal URL or related ticket link",
        type: 3,
        required: false,
      },
    ],
  },
  {
    name: "sprint",
    description: "🏃 Show current sprint issues",
    options: [
      {
        name: "status",
        description: "Filter by status (e.g. 'To Do', 'In Progress')",
        type: 3,
        required: false,
        choices: [
          { name: "In Progress", value: "In Progress" },
          { name: "HotFix", value: "HotFix" },
          { name: "Requirement", value: "Requirement" },
          { name: "TESTING", value: "TESTING" },
        ],
      },
    ],
  },
  {
    name: "mytasks",
    description: "📋 Show tasks assigned to you",
  },
  {
    name: "linkjira",
    description: "🔗 Link your Jira account using email",
    options: [
      {
        name: "email",
        description: "Your Jira email",
        type: 3,
        required: true,
      },
    ],
  },
  {
    name: "zohodesk",
    description: "🎟️ ดึงข้อมูล Ticket จาก Zoho Desk",
    options: [
      {
        name: "developer",
        description: "👤 เลือกชื่อนักพัฒนา (cf_developer) เพื่อกรองข้อมูล",
        type: 3,
        required: false,
        choices: developerChoices,
      },
      {
        name: "product_category",
        description: "📦 เลือก Product Category (cf_product_category) เพื่อกรองข้อมูล",
        type: 3,
        required: false,
        choices: [
          { name: "CarmenV4", value: "CarmenV4" }
        ],
      },
    ],
  },
  {
    name: "reportzoho",
    description: "📊 รายงานสรุปงาน Zoho Desk ของ Developer ในเดือนปัจจุบัน",
  },
  {
    name: "getlicenselist",
    description: "📂 ดึงรายการ License ที่ต้องต่ออายุ",
    options: [
      {
        name: "product",
        description: "เลือก Product ที่ต้องการดึงข้อมูล",
        type: 3,
        required: true,
        choices: [
          { name: "Carmen 4 Cloud", value: "Carmen 4Cloud" },
          { name: "BlueLedgers Cloud", value: "BlueLedgers Cloud" }
        ]
      },
      {
        name: "period",
        description: "เลือกช่วงเดือน (ค่าเริ่มต้น: เดือนปัจจุบัน)",
        type: 3,
        required: false,
        choices: [
          { name: "📅 เดือนปัจจุบัน (Current Month)", value: "current" },
          { name: "⏪ เดือนที่แล้ว (Previous Month)", value: "previous" }
        ]
      }
    ]
  },
  {
    name: "updatezoho",
    description: "🔄 อัปเดตข้อมูล Developer และ วันคาดว่าจะเสร็จ ใน Zoho Desk",
    options: [
      {
        name: "ticket",
        description: "🎫 หมายเลข Ticket (เช่น 46608) หรือ Ticket ID",
        type: 3,
        required: true,
      },
      {
        name: "developer",
        description: "👤 ชื่อนักพัฒนา (Developer)",
        type: 3,
        required: false,
        choices: developerChoices,
      },
      {
        name: "expect_finish",
        description: "📅 วันเวลาคาดว่าจะเสร็จ (เช่น YYYY-MM-DD HH:mm หรือ YYYY-MM-DD)",
        type: 3,
        required: false,
      },
    ],
  },
  {
    name: "help",
    description: "🤖 Show bot help",
  },
];
}

export async function registerCommands(env = process.env) {
  const { APP_ID, BOT_TOKEN } = env;
  if (!APP_ID || !BOT_TOKEN) throw new Error("APP_ID and BOT_TOKEN are required");
  const commands = await getCommands(env);
  for (const command of commands) {
    const result = await fetch(`https://discord.com/api/v10/applications/${APP_ID}/commands`, {
      method: "POST",
      headers: { Authorization: `Bot ${BOT_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify(command),
    });
    if (!result.ok) throw new Error(`Discord command registration failed (HTTP ${result.status})`);
}
return commands.map((command) => command.name);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log("Commands registered:", (await registerCommands()).join(", ")); }
  catch { console.error("Command registration failed. Check local credentials and Discord permissions; secret values were not logged."); process.exitCode = 1; }
}

/**
 * src/services/clientInviteService.ts
 *
 * Manages client invitations to projects.
 *
 * Flow:
 *   1. PM or Tenant Admin calls inviteClient — creates a tenant_users record
 *      (isActive=false, mustChangePassword=true) and a project_members row with
 *      the Client role, then emails a temporary password to the client.
 *   2. Client logs in with the temp password → tenantAuthService checks
 *      mustChangePassword and issues a restricted JWT that forces the UI to the
 *      password-change screen.
 *   3. Client calls completeFirstLogin with their new password → account is activated.
 *   4. PM or Tenant Admin can revoke the invitation at any time — deactivates the
 *      tenant_users account and removes the project_members row.
 *
 * Expiry: invitations expire after DEFAULT_EXPIRY_HOURS (48 h).
 *   The PM or Admin may override this per invitation via expiresInHours.
 *
 * Multiple projects: a Client user (tenant_users row) is created once per email.
 *   Subsequent invitations to additional projects reuse the same user and only
 *   add a new project_members row.
 */

import bcrypt from "bcryptjs";
import { eq, and, inArray, isNull } from "drizzle-orm";
import { db } from "../config/database";
import { roles, tenantUsers, tenants } from "../db/schema";
import { getTenantTables } from "../db/tenantSchema";
import { AppError } from "../middleware/errorHandler";
import { env } from "../config/env";
import { SendEmailCommand } from "@aws-sdk/client-ses";
import { sesClient } from "../config/ses";

const SALT_ROUNDS = 10;
const DEFAULT_EXPIRY_HOURS = 48;
const CLIENT_ROLE_NAME = "Client";
const isDev = env.NODE_ENV !== "production";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface InvitedClient {
  invitationId: string;
  projectId: string;
  userId: string;
  email: string;
  name: string;
  invitedById: string;
  invitedAt: Date;
  acceptedAt: Date | null;
  expiresAt: Date;
  isActive: boolean;
}

// ── Internal helpers ──────────────────────────────────────────────────────────

async function getClientRole(): Promise<{ id: string }> {
  const [row] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.name, CLIENT_ROLE_NAME), isNull(roles.tenantId)))
    .limit(1);
  if (!row) throw new AppError(500, "SETUP_ERROR", "Client role not found. Run the seed first.");
  return row;
}

function generateTempPassword(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%";
  let pwd = "";
  for (let i = 0; i < 12; i++) {
    pwd += chars[Math.floor(Math.random() * chars.length)];
  }
  return pwd;
}

async function sendInviteEmail(
  toEmail: string,
  toName: string,
  projectName: string,
  tenantName: string,
  tempPassword: string,
  loginUrl: string
): Promise<void> {
  const subject = `[Archline] You've been invited to ${projectName}`;
  const body = `Hi ${toName},

You have been invited to access project documents on Archline by ${tenantName}.

Project   : ${projectName}
Login URL : ${loginUrl}
Email     : ${toEmail}
Password  : ${tempPassword}

This is a temporary password. You will be prompted to create a new password on your first login.
This invitation expires in ${DEFAULT_EXPIRY_HOURS} hours.

This is an automated message from Archline by Xovo Systems.`;

  if (isDev) {
    console.log(`[EMAIL] To: ${toEmail}\nSubject: ${subject}\n${body}\n`);
    return;
  }

  try {
    await sesClient.send(new SendEmailCommand({
      Source: env.SES_FROM_EMAIL,
      Destination: { ToAddresses: [toEmail] },
      Message: {
        Subject: { Data: subject },
        Body: { Text: { Data: body } },
      },
    }));
  } catch (err) {
    console.error("[SES] Failed to send client invite email:", err);
  }
}

// ── Public functions ──────────────────────────────────────────────────────────

/**
 * Invites an external client to a project.
 *
 * - If the email already has a tenant_users record (from a previous invitation),
 *   reuses it and only adds a new project_members row.
 * - Creates a new tenant_users record otherwise.
 * - Sends a temporary-password email in both cases.
 */
export async function inviteClient(
  slug: string,
  tenantId: string,
  projectId: string,
  email: string,
  name: string,
  invitedById: string,
  expiresInHours: number = DEFAULT_EXPIRY_HOURS
): Promise<InvitedClient> {
  const { projects, projectMembers, clientInvitations } = getTenantTables(slug);

  // Verify project exists
  const [proj] = await db
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!proj) throw new AppError(404, "PROJECT_NOT_FOUND", "Project not found.");

  // Enforce UNIQUE(project_id, email) in client_invitations
  const [existingInvite] = await db
    .select({ id: clientInvitations.id, userId: clientInvitations.userId })
    .from(clientInvitations)
    .where(and(eq(clientInvitations.projectId, projectId), eq(clientInvitations.email, email)))
    .limit(1);
  if (existingInvite) {
    throw new AppError(409, "ALREADY_INVITED", "This email has already been invited to this project.");
  }

  const clientRole = await getClientRole();
  const tempPassword = generateTempPassword();
  const hashedPassword = await bcrypt.hash(tempPassword, SALT_ROUNDS);
  const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);

  // Find or create tenant_users record
  let userId: string;
  const [existingUser] = await db
    .select({ id: tenantUsers.id, isActive: tenantUsers.isActive })
    .from(tenantUsers)
    .where(and(eq(tenantUsers.tenantId, tenantId), eq(tenantUsers.email, email)))
    .limit(1);

  if (existingUser) {
    userId = existingUser.id;
    // Refresh temp password and reset flags
    await db
      .update(tenantUsers)
      .set({ name, password: hashedPassword, isActive: false, mustChangePassword: true })
      .where(eq(tenantUsers.id, userId));
  } else {
    const [inserted] = await db
      .insert(tenantUsers)
      .values({
        tenantId,
        name,
        email,
        password: hashedPassword,
        isAdmin: false,
        isActive: false,
        roleId: clientRole.id,
        mustChangePassword: true,
      })
      .returning({ id: tenantUsers.id });
    userId = inserted.id;
  }

  // Add project_members row
  await db.insert(projectMembers).values({
    projectId,
    userId,
    roleId: clientRole.id,
    addedById: invitedById,
  });

  // Record invitation
  const [invitation] = await db
    .insert(clientInvitations)
    .values({ projectId, userId, email, invitedById, expiresAt })
    .returning({
      id: clientInvitations.id,
      invitedAt: clientInvitations.invitedAt,
    });

  // Resolve tenant name for the email
  const [tenantRow] = await db
    .select({ name: tenants.name })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  const tenantName = tenantRow?.name ?? "the firm";

  await sendInviteEmail(email, name, proj.name, tenantName, tempPassword, `${env.TENANT_APP_URL}/login`);

  return {
    invitationId: invitation.id,
    projectId,
    userId,
    email,
    name,
    invitedById,
    invitedAt: invitation.invitedAt,
    acceptedAt: null,
    expiresAt,
    isActive: false,
  };
}

/**
 * Lists all client invitations for a project, with current account status.
 */
export async function listInvitations(slug: string, projectId: string): Promise<InvitedClient[]> {
  const { clientInvitations } = getTenantTables(slug);

  const rows = await db
    .select({
      id: clientInvitations.id,
      projectId: clientInvitations.projectId,
      userId: clientInvitations.userId,
      email: clientInvitations.email,
      invitedById: clientInvitations.invitedById,
      invitedAt: clientInvitations.invitedAt,
      acceptedAt: clientInvitations.acceptedAt,
      expiresAt: clientInvitations.expiresAt,
    })
    .from(clientInvitations)
    .where(eq(clientInvitations.projectId, projectId));

  // Join isActive from tenant_users
  const userIds = [...new Set(rows.map((r) => r.userId))];
  const userRows = userIds.length
    ? await db
        .select({ id: tenantUsers.id, name: tenantUsers.name, isActive: tenantUsers.isActive })
        .from(tenantUsers)
        .where(inArray(tenantUsers.id, userIds))
    : [];
  const userMap = new Map(userRows.map((u) => [u.id, u]));

  return rows.map((r) => ({
    invitationId: r.id,
    projectId: r.projectId,
    userId: r.userId,
    email: r.email,
    name: userMap.get(r.userId)?.name ?? r.email,
    invitedById: r.invitedById,
    invitedAt: r.invitedAt,
    acceptedAt: r.acceptedAt,
    expiresAt: r.expiresAt,
    isActive: userMap.get(r.userId)?.isActive ?? false,
  }));
}

/**
 * Revokes a client invitation:
 * - Deletes the client_invitations row.
 * - Removes the project_members row.
 * - Deactivates the tenant_users record (so the client can no longer log in).
 *   If the client is invited to other projects, their account remains active.
 */
export async function revokeInvitation(slug: string, projectId: string, invitationId: string): Promise<void> {
  const { clientInvitations, projectMembers } = getTenantTables(slug);

  const [inv] = await db
    .select({ id: clientInvitations.id, userId: clientInvitations.userId, email: clientInvitations.email })
    .from(clientInvitations)
    .where(and(eq(clientInvitations.id, invitationId), eq(clientInvitations.projectId, projectId)))
    .limit(1);

  if (!inv) throw new AppError(404, "INVITATION_NOT_FOUND", "Invitation not found.");

  const clientRole = await getClientRole();

  // Remove the project_members row for this project
  await db
    .delete(projectMembers)
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        eq(projectMembers.userId, inv.userId),
        eq(projectMembers.roleId, clientRole.id)
      )
    );

  // Check if the client is a member of any other project
  const otherMemberships = await db
    .select({ id: projectMembers.id })
    .from(projectMembers)
    .where(and(eq(projectMembers.userId, inv.userId), eq(projectMembers.roleId, clientRole.id)));

  if (otherMemberships.length === 0) {
    // No remaining project memberships — deactivate the account
    await db
      .update(tenantUsers)
      .set({ isActive: false })
      .where(eq(tenantUsers.id, inv.userId));
  }

  // Delete the invitation record
  await db.delete(clientInvitations).where(eq(clientInvitations.id, invitationId));
}

/**
 * Completes first login for a client: sets a new permanent password and activates
 * the account. Called after the tenant portal detects mustChangePassword = true.
 */
export async function completeFirstLogin(
  tenantId: string,
  userId: string,
  newPassword: string
): Promise<void> {
  const [user] = await db
    .select({ id: tenantUsers.id, tenantId: tenantUsers.tenantId })
    .from(tenantUsers)
    .where(and(eq(tenantUsers.id, userId), eq(tenantUsers.tenantId, tenantId)))
    .limit(1);

  if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found.");

  const hashed = await bcrypt.hash(newPassword, SALT_ROUNDS);
  await db
    .update(tenantUsers)
    .set({ password: hashed, isActive: true, mustChangePassword: false })
    .where(eq(tenantUsers.id, userId));
}

/**
 * Marks the invitation as accepted (sets acceptedAt to now).
 * Called after completeFirstLogin.
 */
export async function markInvitationAccepted(slug: string, userId: string): Promise<void> {
  const { clientInvitations } = getTenantTables(slug);
  await db
    .update(clientInvitations)
    .set({ acceptedAt: new Date() })
    .where(eq(clientInvitations.userId, userId));
}

# Remove the temporary admin password from AWS

**For:** Adriel (AWS admin) · **Time:** about 15 minutes · **Account:** `508375325825` · **Region:** `ap-southeast-2` (Sydney)

## Why
The first admin has signed in and set up MFA, so the temporary password in AWS has done its job. Removing it means the password no longer sits in Secrets Manager, and the deploy stops trying to create the admin account.

**Do these steps in order.** If the secret is deleted while `srca-prod` still points to it, every deploy fails with `failed to get one or more secrets` (the same error as deploy #20).

> ⚠️ **Only touch `srca/admin-password`.** Never delete or change `srca/mfa-encryption-key`: without it, nobody can sign in with MFA. Leave `srca/session` and `srca/app-db` alone too.

---

## Step 1: Remove `ADMIN_PASSWORD` from the environment

**Console**
1. Go to Elastic Beanstalk → Environments → **srca-prod** → **Configuration**.
2. Open **Updates, monitoring, and logging** → **Edit**, and scroll to the environment properties / environment secrets.
3. Remove the row **`ADMIN_PASSWORD`**. Delete the whole row; don't just blank the value.
4. Leave `ADMIN_EMAIL` and `ADMIN_NAME`. They do nothing without the password.
5. Click **Apply**. The app servers restart, and the site stays up.
6. Wait until the environment shows **Ready** and Health **Green (OK)**.

**CLI (alternative)**
```bash
# 1. See how ADMIN_PASSWORD is stored (which namespace)
aws elasticbeanstalk describe-configuration-settings --region ap-southeast-2 \
  --application-name srca --environment-name srca-prod \
  --query "ConfigurationSettings[0].OptionSettings[?OptionName=='ADMIN_PASSWORD'].[Namespace,OptionName]" \
  --output text

# 2. Remove it (use the namespace printed above; environmentsecrets is expected)
aws elasticbeanstalk update-environment --region ap-southeast-2 \
  --environment-name srca-prod \
  --options-to-remove Namespace=aws:elasticbeanstalk:application:environmentsecrets,OptionName=ADMIN_PASSWORD

# 3. Re-run every 30 s until it prints: Ready  Green
aws elasticbeanstalk describe-environments --region ap-southeast-2 \
  --environment-names srca-prod --query 'Environments[0].[Status,Health]' --output text
```

✅ **Before moving on:** the environment is Ready + Green, and running step 1 of the CLI prints nothing.

---

## Step 2: Remove the secret from the instance role's policy

1. Go to **IAM** → Roles → **`srca-eb-ec2-role`**.
2. Open the policy that allows `secretsmanager:GetSecretValue`.
3. Delete the resource line for `srca/admin-password-*`. Keep the other three:
   ```json
   "Resource": [
     "arn:aws:secretsmanager:ap-southeast-2:508375325825:secret:srca/app-db-*",
     "arn:aws:secretsmanager:ap-southeast-2:508375325825:secret:srca/session-*",
     "arn:aws:secretsmanager:ap-southeast-2:508375325825:secret:srca/mfa-encryption-key-*"
   ]
   ```
4. Save.

If you gave Logan's IAM group (`srca-auth-dev`) permission to read `srca/admin-password`, remove that statement too.

---

## Step 3: Delete the secret

**Console:** Secrets Manager → **`srca/admin-password`** → **Actions → Delete secret**. Set the waiting period to **7 days**, then confirm.

**CLI:**
```bash
aws secretsmanager delete-secret --region ap-southeast-2 \
  --secret-id srca/admin-password --recovery-window-in-days 7
```

Don't use "force delete without recovery". The 7-day window lets you undo a mistake (see "If something goes wrong" below).

---

## Step 4: Prove deploys still work

1. In GitHub, open **Actions → "Deploy to Elastic Beanstalk" → Run workflow** on `main`. Use **Run workflow**, not "Re-run".
2. The run should finish **green**, and `srca-prod` should stay **Green**.
3. Optional: in CloudWatch → `/aws/elasticbeanstalk/srca-prod/var/log/eb-engine.log` (or `cfn-init-cmd.log`), the `02_seed_admin` step should now print `Skipping admin seed`. That's expected and correct.
4. Ask Logan to sign in once more at https://srca.2-02.is404.net/login. His password and 6-digit code should still work. Removing the secret doesn't change his password.

---

## If something goes wrong

| What you see | Cause | Fix |
|---|---|---|
| Deploy fails: `failed to get one or more secrets ... srca/admin-password` | The `ADMIN_PASSWORD` property still exists but the secret or permission is gone | Finish Step 1 (remove the property), then run the workflow again |
| Same error, and you need the secret back | Deleted too early | Within 7 days, run `aws secretsmanager restore-secret --region ap-southeast-2 --secret-id srca/admin-password`, re-add the role permission, then redo the steps in order |
| Error mentions `srca/mfa-encryption-key` | The wrong line was removed from the role policy | Put `srca/mfa-encryption-key-*` back in the policy (Step 2) and redeploy |
| Logan can't sign in | Not related to this cleanup: the account and password live in the database | Tell Logan; don't recreate anything |

---

## Later: adding another admin the same way
1. Create a new `srca/admin-password` secret and give `srca-eb-ec2-role` permission to read it.
2. Set `ADMIN_EMAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD` to the new person's details.
3. Run the deploy workflow. The new admin account is created, and existing accounts are never changed.
4. Once the new person has signed in with MFA, repeat this cleanup.

## Done when
- [ ] `ADMIN_PASSWORD` is gone from `srca-prod`, and the environment is Green
- [ ] `srca-eb-ec2-role` can read only `srca/app-db`, `srca/session` and `srca/mfa-encryption-key`
- [ ] `srca/admin-password` is scheduled for deletion (7 days)
- [ ] A fresh "Run workflow" deploy is green, and Logan can still sign in

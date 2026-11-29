import { createHash } from 'node:crypto';
import { pdf, statementWorld, type Borrower, type Tenant } from './fixtures/statement-world';

const THREE: [string, Buffer][] = [
  ['statement-2026-08.pdf', pdf('august')],
  ['statement-2026-09.pdf', pdf('september')],
  ['statement-2026-10.pdf', pdf('october')],
];

describe('documents-statement-upload', () => {
  const {
    http,
    signIn,
    tenant,
    referred,
    requestDocuments,
    upload,
    detail,
    documents,
    openRequests,
    storedDocuments,
    seededCase,
    expectProblem,
  } = statementWorld();

  const requested = async (t: Tenant, customerRef = 'SYN-F2-THIN') => {
    const r = await referred(t, customerRef);
    expect((await requestDocuments(r.c.id, t.officerToken)).status).toBe(201);
    return r;
  };

  const status = ({ channelToken, customerRef }: Borrower, applicationId: string) =>
    http()
      .get(`/v1/applications/${applicationId}/status`)
      .set('Authorization', `Bearer ${channelToken}`)
      .set('X-Customer-Ref', customerRef);

  it('Borrower uploads statements and the request closes', async () => {
    const t = await tenant();
    const { c, applicationId, borrower } = await requested(t);

    const res = await upload(borrower, applicationId, THREE);

    expect(res.status).toBe(201);
    expect(res.body.documents).toHaveLength(3);
    for (const [name, content] of THREE)
      expect(res.body.documents).toContainEqual(
        expect.objectContaining({
          name,
          documentType: 'bank_statements',
          contentType: 'application/pdf',
          size: content.length,
          sha256: createHash('sha256').update(content).digest('hex'),
        }),
      );
    expect(await openRequests(c)).toBe(0);
    expect((await status(borrower, applicationId)).body.nextAction).toBeNull();
  });

  it('A malformed upload is refused and nothing is stored', async () => {
    const t = await tenant();
    const { c, applicationId, borrower } = await requested(t);
    const four: [string, Buffer][] = [...THREE, ['statement-2026-11.pdf', pdf('november')]];

    expectProblem(await upload(borrower, applicationId, four), 400);
    expectProblem(await upload(borrower, applicationId, []), 400);
    expectProblem(
      await upload(borrower, applicationId, [['statement.pdf', pdf()]], 'payslip'),
      400,
    );
    expect(await storedDocuments(t.tenantId, applicationId)).toBe(0);
    expect(await openRequests(c)).toBe(1);
  });

  it('A wrong format is refused and nothing is stored', async () => {
    const t = await tenant();
    const { c, applicationId, borrower } = await requested(t);

    const res = await upload(borrower, applicationId, [
      ['statement-2026-10.pdf', pdf()],
      ['statement.pdf', Buffer.from('plain text pretending to be a statement')],
    ]);

    expectProblem(res, 422);
    expect(await storedDocuments(t.tenantId, applicationId)).toBe(0);
    expect(await openRequests(c)).toBe(1);
  });

  it('An oversized file is refused and nothing is stored', async () => {
    const t = await tenant();
    const { c, applicationId, borrower } = await requested(t);
    const big = Buffer.concat([pdf(), Buffer.alloc(5 * 1024 * 1024 + 1 - pdf().length)]);
    expect(big.length).toBe(5_242_881);

    const res = await upload(borrower, applicationId, [['statement-big.pdf', big]]);

    expectProblem(res, 422);
    expect(await storedDocuments(t.tenantId, applicationId)).toBe(0);
    expect(await openRequests(c)).toBe(1);
  });

  it('An upload without an open request returns 409', async () => {
    const t = await tenant();
    const { applicationId, borrower } = await referred(t);

    expectProblem(await upload(borrower, applicationId, [['statement.pdf', pdf()]]), 409);
    expect(await storedDocuments(t.tenantId, applicationId)).toBe(0);
  });

  it('Another tenant or borrower cannot upload', async () => {
    const a = await tenant();
    const b = await tenant();
    const { c, applicationId, borrower } = await requested(a);
    const files: [string, Buffer][] = [['statement.pdf', pdf()]];

    expectProblem(
      await upload({ ...borrower, channelToken: b.channelToken }, applicationId, files),
      404,
    );
    expectProblem(
      await upload({ ...borrower, customerRef: 'SYN-OTHER-001' }, applicationId, files),
      404,
    );
    expect(await storedDocuments(a.tenantId, applicationId)).toBe(0);
    expect(await openRequests(c)).toBe(1);
  });

  it('F2 statements are analysed and labelled simulated', async () => {
    const t = await tenant();
    const { c, applicationId, borrower } = await requested(t);
    expect((await upload(borrower, applicationId, THREE)).status).toBe(201);

    const res = await documents(c.id, t.officerToken);

    expect(res.status).toBe(200);
    expect(res.body.statementAnalysis).toMatchObject({
      outcome: 'analysed',
      providerMode: 'simulated',
      averageMonthlySalaryCredit: '54800.00',
      monthsCovered: 3,
      monthsWithSalaryCredit: 3,
      recurringObligations: [expect.objectContaining({ monthlyAmount: '6000.00' })],
      averageDailyBalance: '18450.00',
      returnedItems: 0,
    });
    expect(res.body.statementAnalysis.recurringObligations).toHaveLength(1);
  });

  it('Statements the provider cannot analyse are stored as no analysis', async () => {
    const t = await tenant();
    const { c, applicationId, borrower } = await requested(t, 'SYN-FRAUD-HIGH');

    const res = await upload(borrower, applicationId, [['statement.pdf', pdf()]]);

    expect(res.status).toBe(201);
    expect((await documents(c.id, t.officerToken)).body.statementAnalysis).toMatchObject({
      outcome: 'no_analysis',
      providerMode: 'simulated',
    });
    expect((await detail(c.id, t.officerToken)).body.activity.at(-1)).toMatchObject({
      actor: 'System',
      action: 'Bank statements could not be analysed',
    });
  });

  it('An analysis outage keeps the upload', async () => {
    const t = await tenant();
    const { c, applicationId, borrower } = await requested(t, 'SYN-OUTAGE');

    const res = await upload(borrower, applicationId, [['statement.pdf', pdf()]]);
    const docs = await documents(c.id, t.officerToken);

    expect(res.status).toBe(201);
    expect(docs.body.uploads).toEqual([expect.objectContaining({ name: 'statement.pdf' })]);
    expect(docs.body.statementAnalysis).toMatchObject({
      outcome: 'unavailable',
      unavailableReason: 'outage',
      providerMode: null,
    });
  });

  it('The upload and the analysis appear in the case history', async () => {
    const t = await tenant();
    const { c, applicationId, borrower } = await requested(t);
    expect((await upload(borrower, applicationId, THREE)).status).toBe(201);

    const { activity } = (await detail(c.id, t.officerToken)).body;

    expect(activity.slice(-2)).toEqual([
      expect.objectContaining({
        actor: c.displayName,
        action: 'Uploaded bank statements in the app',
        stageBefore: 'review',
        stageAfter: 'review',
      }),
      expect.objectContaining({
        actor: 'System',
        action: 'Bank statements analysed',
        stageBefore: 'review',
        stageAfter: 'review',
      }),
    ]);
    expect(JSON.stringify(activity)).not.toMatch(/54,?800/);
  });

  it('A case without uploads has no analysis', async () => {
    const two = await seededCase('Synthetic Applicant Two');

    const res = await documents(two.id, await signIn('officer'));

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ uploads: [], statementAnalysis: null });
  });
});

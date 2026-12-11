import { useTranslation } from "react-i18next";
import { Button } from "../ui";
import StudioDialog from "./StudioDialog";

/** Yes/no question. `request` = {title, text, okLabel, danger?, onOk} or null (closed). */
const ConfirmDialog = ({ request, onCancel }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <StudioDialog
      open={Boolean(request)}
      title={request?.title ?? ""}
      onClose={onCancel}
      testId="studio-confirm"
      footer={
        <>
          <Button variant="outline" onClick={onCancel} data-testid="studio-confirm-cancel">
            {t("apply.cancel")}
          </Button>
          <Button variant={request?.danger ? "danger" : "primary"} onClick={request?.onOk} data-testid="studio-confirm-ok">
            {request?.okLabel}
          </Button>
        </>
      }
    >
      <p className="text-muted">{request?.text}</p>
    </StudioDialog>
  );
};

export default ConfirmDialog;

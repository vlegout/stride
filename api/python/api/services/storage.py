import datetime

import boto3
import yaml
from botocore.exceptions import ClientError

from api.config import (
    BUCKET,
    OBJECT_STORAGE_ENDPOINT,
    OBJECT_STORAGE_REGION,
    SCW_ACCESS_KEY,
    SCW_SECRET_KEY,
)
from api.services.exceptions import StorageServiceError
from api.utils import generate_random_string


def create_s3_client():
    """Create and return a configured S3 client for Scaleway Object Storage."""
    return boto3.client(
        "s3",
        endpoint_url=OBJECT_STORAGE_ENDPOINT,
        region_name=OBJECT_STORAGE_REGION,
        aws_access_key_id=SCW_ACCESS_KEY,
        aws_secret_access_key=SCW_SECRET_KEY,
    )


class StorageService:
    def __init__(self):
        self.bucket = BUCKET
        self._client = None

    @property
    def client(self):
        if self._client is None:
            self._client = create_s3_client()
        return self._client

    def upload_activity_files(
        self,
        fit_file_path: str,
        fit_filename: str,
        title: str,
        race: bool,
        description: str = "",
    ) -> None:
        fit_s3_key = f"data/fit/{fit_filename}"
        self.upload_file(fit_file_path, fit_s3_key)

        now = datetime.datetime.now()
        yaml_s3_key = f"data/{now.year}/{now.month:02d}/{generate_random_string()}.yaml"
        yaml_content = {"fit": fit_filename, "title": title, "race": race}
        if description:
            yaml_content["description"] = description
        yaml_string = yaml.dump(yaml_content, default_flow_style=False)
        self.upload_content(yaml_string, yaml_s3_key, content_type="text/yaml")

    def upload_file(self, file_path: str, s3_key: str) -> None:
        try:
            self.client.upload_file(file_path, self.bucket, s3_key)
        except ClientError as e:
            raise StorageServiceError(
                f"Failed to upload file to object storage: {e!s}"
            ) from e

    def upload_content(
        self,
        content: str,
        s3_key: str,
        content_type: str = "text/plain",
    ) -> None:
        try:
            self.client.put_object(
                Bucket=self.bucket,
                Key=s3_key,
                Body=content.encode("utf-8"),
                ContentType=content_type,
            )
        except ClientError as e:
            raise StorageServiceError(
                f"Failed to upload content to object storage: {e!s}"
            ) from e

    def download_file(self, s3_key: str, local_path: str) -> None:
        try:
            self.client.download_file(self.bucket, s3_key, local_path)
        except ClientError as e:
            error_code = e.response.get("Error", {}).get("Code", "")
            if error_code == "404" or error_code == "NoSuchKey":
                raise StorageServiceError(
                    f"File not found in object storage: {s3_key}"
                ) from e
            raise StorageServiceError(
                f"Failed to download file from object storage: {e!s}"
            ) from e

    def fit_download_url(self, fit_filename: str, expires_in: int) -> str:
        s3_key = f"data/fit/{fit_filename}"
        try:
            self.client.head_object(Bucket=self.bucket, Key=s3_key)
        except ClientError as e:
            error_code = e.response.get("Error", {}).get("Code", "")
            if error_code in ("404", "NoSuchKey", "NotFound"):
                raise StorageServiceError(
                    f"File not found in object storage: {s3_key}"
                ) from e
            raise StorageServiceError(
                f"Failed to read file from object storage: {e!s}"
            ) from e
        return self.client.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": self.bucket,
                "Key": s3_key,
                "ResponseContentDisposition": (
                    f'attachment; filename="{fit_filename}"'
                ),
                "ResponseContentType": "application/octet-stream",
            },
            ExpiresIn=expires_in,
        )
